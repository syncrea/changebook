import { mkdir, readdir, readFile, rename, rm } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

import {
  BUNDLE_ID,
  INDEX_VERSION,
  indexBundle,
  readBundleJson,
  type BundleFiles,
  type BundleJson,
  type FileParts,
  type VersionIndex,
} from '@changebook/format';
import {
  readBundleFolder,
  writeBundleFolder,
} from '@changebook/format/archive';
import {
  versionMetaSchema,
  type VersionMeta,
} from '@changebook/format/contract';

import { createKeyedLock, randomName, writeAtomic } from '../../lib/files.js';
import { applyEntry, foldLog, type BundleState } from './fold.js';
import {
  dataLayout,
  DELETED_KEEP_MS,
  deletedAt,
  deletedName,
  type DataLayout,
} from './layout.js';
import { appendLogEntry, readLog, type LogEntry } from './log.js';
import { lazyContents, readFileParts } from './parts.js';

/** What the server keeps in memory of a published version: its `bundle.json` and its metadata. */
export interface VersionRecord {
  readonly bundle: BundleJson;
  readonly meta: VersionMeta;
}

/** A bundle as the store holds it: its log, the log's fold, and its versions. */
export interface BundleRecord {
  readonly id: string;
  readonly entries: readonly LogEntry[];
  readonly state: BundleState;
  readonly versions: ReadonlyMap<number, VersionRecord>;
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown
  ? Omit<T, K>
  : never;

/** A log entry to append: the store gives it its id, and its time unless it has one. */
export type NewLogEntry = DistributiveOmit<LogEntry, 'id' | 'at'> & {
  readonly at?: string;
};

/** What {@link BundleTx.commitVersion} stores (D2 step 4). */
export interface NewVersion {
  readonly files: BundleFiles;
  /** The uploaded archive; moved into place (it must be on the data folder's file system). */
  readonly archivePath: string;
  readonly meta: VersionMeta;
  /** The version's skeleton (lean-version-index D1): what is stored as its index. */
  readonly index: VersionIndex;
  readonly entry: NewLogEntry & { readonly type: 'version-published' };
}

/** Work on one bundle under its lock. */
export interface BundleTx {
  readonly id: string;
  /** The bundle as it is now; `undefined` for an id without versions. Updated by every append. */
  readonly record: () => BundleRecord | undefined;
  /** Appends an entry to the bundle's log, flushed, and folds it in; answers the entry as written. */
  readonly append: (entry: NewLogEntry) => Promise<LogEntry>;
  /** Stores a new version (files, archive, meta, index), then appends its `version-published` entry. */
  readonly commitVersion: (version: NewVersion) => Promise<LogEntry>;
}

/** Options of {@link openBundleStore}. */
export interface StoreOptions {
  readonly now?: () => Date;
  /** Where the store tells of what it repaired or left out. */
  readonly warn?: (message: string) => void;
}

/**
 * The bundles on disk and their state in memory (add-api D1, D2, D11). Every change of a bundle runs under the
 * bundle's lock through {@link BundleStore.transact}; comments, reviews and status changes are log entries
 * appended there.
 */
export interface BundleStore {
  readonly layout: DataLayout;
  /** Every bundle with at least one version. */
  readonly list: () => readonly BundleRecord[];
  readonly get: (id: string) => BundleRecord | undefined;
  /** Runs `work` under the bundle's lock (one at a time per id, in order). */
  readonly transact: <T>(
    id: string,
    work: (tx: BundleTx) => Promise<T>,
  ) => Promise<T>;
  /** Appends one entry under the bundle's lock (for changes that need no check against the state). */
  readonly append: (id: string, entry: NewLogEntry) => Promise<LogEntry>;
  /** The paths of a version's files (sorted); `undefined` for an unknown version. */
  readonly versionPaths: (
    id: string,
    n: number,
  ) => Promise<ReadonlySet<string> | undefined>;
  /**
   * A version's index (its skeleton, lean-version-index D1), rebuilt and stored again when missing or made by
   * another indexer. The last {@link SKELETON_CACHE} used are kept in memory (D4).
   */
  readonly versionIndex: (
    id: string,
    n: number,
  ) => Promise<VersionIndex | undefined>;
  /**
   * The parts of the named files of a version (lean-version-index D2, D4): each touched file's diff, read by its
   * byte range from `changes.patch`, and its contents; a context file's content. Read now and not kept: the source
   * knows only those files. `undefined` for an unknown version.
   */
  readonly fileParts: (
    id: string,
    n: number,
    paths: readonly string[],
  ) => Promise<FileParts | undefined>;
  /**
   * A source of a version's file contents that reads each when it is asked for (lean-version-index D5): what
   * `compareVersions` takes, which reads only the files whose hashes differ. `undefined` for an unknown version.
   */
  readonly lazyContents: (
    id: string,
    n: number,
  ) => Promise<FileParts | undefined>;
  /** Moves a bundle to `deleted/` under its lock; `false` when there is none. */
  readonly remove: (id: string) => Promise<boolean>;
}

/** A version's stored index, or a new one (stored again) when it is missing or made by another indexer. */
const readVersionIndex = async (
  layout: DataLayout,
  id: string,
  n: number,
): Promise<VersionIndex> => {
  try {
    const stored = (await readJson(layout.index(id, n))) as VersionIndex;
    if (stored.indexVersion === INDEX_VERSION) return stored;
  } catch (error) {
    if (!isMissing(error) && !(error instanceof SyntaxError)) throw error;
  }
  const { index } = indexBundle(await readBundleFolder(layout.version(id, n)));
  await writeAtomic(layout.index(id, n), JSON.stringify(index));
  return index;
};

/** How many skeletons the store keeps in memory (lean-version-index D4): those used last. */
export const SKELETON_CACHE = 32;

/** A map that keeps its last `size` used entries. */
const createLru = <V>(size: number) => {
  const entries = new Map<string, V>();
  return {
    get: (key: string): V | undefined => {
      const value = entries.get(key);
      if (value !== undefined) {
        entries.delete(key);
        entries.set(key, value);
      }
      return value;
    },
    set: (key: string, value: V): void => {
      entries.delete(key);
      entries.set(key, value);
      while (entries.size > size) {
        const oldest = entries.keys().next().value as string;
        entries.delete(oldest);
      }
    },
    deleteWhere: (keep: (key: string) => boolean): void => {
      for (const key of [...entries.keys()])
        if (!keep(key)) entries.delete(key);
    },
  };
};

/**
 * The skeletons in memory (lean-version-index D4): the last {@link SKELETON_CACHE} used, and in front of them the
 * reads in progress, shared by the requests that need the same one at the same time (a version 3 index of a large
 * change is a slow rebuild). `known` says whether a version exists.
 */
const createIndexCache = (
  layout: DataLayout,
  known: (id: string, n: number) => boolean,
) => {
  const loading = new Map<string, Promise<VersionIndex>>();
  const kept = createLru<VersionIndex>(SKELETON_CACHE);
  return {
    read: (id: string, n: number): Promise<VersionIndex | undefined> => {
      if (!known(id, n)) return Promise.resolve(undefined);
      const key = `${id}/${n}`;
      const cached = kept.get(key);
      if (cached !== undefined) return Promise.resolve(cached);
      const running = loading.get(key);
      if (running !== undefined) return running;
      const read = readVersionIndex(layout, id, n)
        .then((index) => {
          if (known(id, n)) kept.set(key, index);
          return index;
        })
        .finally(() => loading.delete(key));
      loading.set(key, read);
      return read;
    },
    keep: (id: string, n: number, index: VersionIndex): void =>
      kept.set(`${id}/${n}`, index),
    forget: (id: string): void =>
      kept.deleteWhere((key) => !key.startsWith(`${id}/`)),
  };
};

/** How many bundles the start loads at once. */
const LOAD_CONCURRENCY = 16;

/** The injection token of the {@link BundleStore}. */
export const BUNDLE_STORE = Symbol('BUNDLE_STORE');

/** A new id for a log entry. */
export const entryId = (): string => `e_${randomName()}`;
/** A new id for a reply. */
export const replyId = (): string => `r_${randomName()}`;

const isMissing = (error: unknown): boolean =>
  (error as NodeJS.ErrnoException).code === 'ENOENT';

const listDir = async (dir: string): Promise<readonly string[]> => {
  try {
    return await readdir(dir);
  } catch (error) {
    if (isMissing(error)) return [];
    throw error;
  }
};

const readJson = async (path: string): Promise<unknown> =>
  JSON.parse(await readFile(path, 'utf8')) as unknown;

const loadVersion = async (
  layout: DataLayout,
  id: string,
  n: number,
): Promise<VersionRecord> => {
  const bundle = readBundleJson(
    await readFile(join(layout.version(id, n), 'bundle.json'), 'utf8'),
  );
  if (!bundle.ok)
    throw new Error(`${id} version ${n}: bundle.json: ${bundle.error.message}`);
  const meta = versionMetaSchema.parse(await readJson(layout.meta(id, n)));
  return { bundle: bundle.value, meta };
};

/** The entry that a version folder without its log line gets at start (D2 step 5). */
export const recoveredEntry = (record: VersionRecord): LogEntry => ({
  id: entryId(),
  at: record.meta.publishedAt,
  author: record.meta.publisher,
  type: 'version-published',
  version: record.bundle.version,
  status: record.bundle.status,
  addresses: (record.bundle.addresses ?? []).map((a) => ({
    comment: a.comment,
    reply: replyId(),
    body: a.reply,
  })),
});

/** Removes the leftovers of a publish that did not reach its commit point (D2 step 5). */
const cleanVersions = async (
  layout: DataLayout,
  id: string,
  committed: ReadonlySet<number>,
): Promise<void> => {
  for (const name of await listDir(layout.versions(id))) {
    const number = /^(\d+)\.(?:tar\.gz|meta\.json|index\.json)$/.exec(name);
    const orphan = number !== null && !committed.has(Number(number[1]));
    if (name.startsWith('.tmp-') || name.endsWith('.tmp') || orphan)
      await rm(join(layout.versions(id), name), {
        recursive: true,
        force: true,
      });
  }
};

const loadBundle = async (
  layout: DataLayout,
  id: string,
  warn: (message: string) => void,
): Promise<BundleRecord | undefined> => {
  const numbers = (await listDir(layout.versions(id)))
    .filter((name) => /^[1-9]\d*$/.test(name))
    .map(Number)
    .sort((a, b) => a - b);
  await cleanVersions(layout, id, new Set(numbers));
  if (numbers.length === 0) return undefined;
  const versions = new Map<number, VersionRecord>();
  for (const n of numbers) versions.set(n, await loadVersion(layout, id, n));
  const log = await readLog(layout.log(id));
  for (const problem of log.problems)
    warn(`${id}: log.jsonl line ${problem.line} left out: ${problem.message}`);
  const entries = [...log.entries];
  const logged = new Set(
    entries.flatMap((e) => (e.type === 'version-published' ? [e.version] : [])),
  );
  for (const n of numbers) {
    if (logged.has(n)) continue;
    const entry = recoveredEntry(versions.get(n) as VersionRecord);
    await appendLogEntry(layout.log(id), entry);
    entries.push(entry);
    warn(`${id}: version ${n} had no log line; recovered`);
  }
  return { id, entries, state: foldLog(entries), versions };
};

const purgeDeleted = async (
  layout: DataLayout,
  now: Date,
  warn: (message: string) => void,
): Promise<void> => {
  for (const name of await listDir(layout.deleted)) {
    const at = deletedAt(name);
    if (at === undefined) {
      warn(`deleted/${name}: not a name of a deleted change; left alone`);
      continue;
    }
    if (now.getTime() - at.getTime() >= DELETED_KEEP_MS)
      await rm(join(layout.deleted, name), { recursive: true, force: true });
  }
};

const listFiles = async (dir: string): Promise<ReadonlySet<string>> => {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return new Set(
    entries
      .filter((entry) => entry.isFile())
      .map((entry) =>
        relative(dir, join(entry.parentPath, entry.name)).split(sep).join('/'),
      )
      .sort(),
  );
};

const commit = async (
  layout: DataLayout,
  id: string,
  version: NewVersion,
): Promise<void> => {
  const n = version.entry.version;
  await mkdir(layout.versions(id), { recursive: true });
  // The archive, meta and index go first; a crash before the folder's rename leaves them as orphans that the next
  // start removes. The rename of the folder is the commit point.
  await rename(version.archivePath, layout.archive(id, n));
  await writeAtomic(layout.meta(id, n), JSON.stringify(version.meta));
  await writeAtomic(layout.index(id, n), JSON.stringify(version.index));
  const temp = join(layout.versions(id), `.tmp-${randomName()}`);
  const written = await writeBundleFolder(temp, version.files);
  if (!written.ok) {
    await rm(temp, { recursive: true, force: true });
    throw new Error(`cannot write version ${n} of ${id}: ${written.error}`);
  }
  await rename(temp, layout.version(id, n));
};

/** Opens the data folder: creates it, empties `tmp/`, removes old deleted changes, loads and repairs every bundle. */
export const openBundleStore = async (
  dataDir: string,
  options: StoreOptions = {},
): Promise<BundleStore> => {
  const now = options.now ?? (() => new Date());
  const warn = options.warn ?? (() => undefined);
  const layout = dataLayout(dataDir);
  for (const dir of [layout.bundles, layout.deleted]) {
    await mkdir(dir, { recursive: true });
  }
  await rm(layout.tmp, { recursive: true, force: true });
  await mkdir(layout.tmp, { recursive: true });
  await purgeDeleted(layout, now(), warn);

  const records = new Map<string, BundleRecord>();
  const ids = (await listDir(layout.bundles)).filter((id) => {
    if (BUNDLE_ID.test(id)) return true;
    warn(`bundles/${id}: not a bundle id; left alone`);
    return false;
  });
  // A few bundles at a time: the start reads thousands of small files.
  let next = 0;
  const loadNext = async (): Promise<void> => {
    while (next < ids.length) {
      const id = ids[next++] as string;
      const record = await loadBundle(layout, id, warn);
      if (record !== undefined) records.set(id, record);
    }
  };
  await Promise.all(Array.from({ length: LOAD_CONCURRENCY }, loadNext));

  const lock = createKeyedLock();
  const paths = new Map<string, ReadonlySet<string>>();
  const known = (id: string, n: number): boolean =>
    records.get(id)?.versions.has(n) === true;
  const skeletons = createIndexCache(layout, known);
  const versionIndex = skeletons.read;

  const appendTo = async (
    id: string,
    entry: NewLogEntry,
    version?: VersionRecord,
  ): Promise<LogEntry> => {
    // The schema checks the entry as it is written (appendLogEntry).
    const written = {
      ...entry,
      id: entryId(),
      at: entry.at ?? now().toISOString(),
    } as LogEntry;
    await mkdir(layout.bundle(id), { recursive: true });
    await appendLogEntry(layout.log(id), written);
    const before = records.get(id);
    const versions = new Map(before?.versions);
    if (version !== undefined) versions.set(version.bundle.version, version);
    records.set(id, {
      id,
      entries: [...(before?.entries ?? []), written],
      state: applyEntry(before?.state ?? foldLog([]), written),
      versions,
    });
    return written;
  };

  const transact = <T>(
    id: string,
    work: (tx: BundleTx) => Promise<T>,
  ): Promise<T> =>
    lock.run(id, () =>
      work({
        id,
        record: () => records.get(id),
        append: (entry) => appendTo(id, entry),
        commitVersion: async (version) => {
          await commit(layout, id, version);
          skeletons.keep(id, version.entry.version, version.index);
          return appendTo(id, version.entry, {
            bundle: version.index.bundle as BundleJson,
            meta: version.meta,
          });
        },
      }),
    );

  return {
    layout,
    list: () => [...records.values()],
    get: (id) => records.get(id),
    transact,
    append: (id, entry) => transact(id, (tx) => tx.append(entry)),
    versionPaths: async (id, n) => {
      if (records.get(id)?.versions.has(n) !== true) return undefined;
      const key = `${id}/${n}`;
      const known = paths.get(key);
      if (known !== undefined) return known;
      const found = await listFiles(layout.version(id, n));
      paths.set(key, found);
      return found;
    },
    versionIndex,
    fileParts: async (id, n, paths) => {
      const index = await versionIndex(id, n);
      return index === undefined
        ? undefined
        : readFileParts(layout.version(id, n), index, paths);
    },
    lazyContents: async (id, n) => {
      const index = await versionIndex(id, n);
      return index === undefined
        ? undefined
        : lazyContents(layout.version(id, n), index);
    },
    remove: (id) =>
      lock.run(id, async () => {
        if (!records.has(id)) return false;
        await rename(
          layout.bundle(id),
          join(layout.deleted, deletedName(id, now())),
        );
        records.delete(id);
        for (const key of [...paths.keys()])
          if (key.startsWith(`${id}/`)) paths.delete(key);
        skeletons.forget(id);
        return true;
      }),
  };
};
