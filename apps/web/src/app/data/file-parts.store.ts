import { computed, inject } from '@angular/core';
import {
  contextPath,
  type FilePart,
  type FileParts,
  type VersionIndex,
} from '@changebook/format';
import { apiPaths, fileDiffAnswerSchema } from '@changebook/format/contract';
import {
  patchState,
  signalStore,
  withComputed,
  withMethods,
  withProps,
  withState,
} from '@ngrx/signals';

import { ApiClient, type RequestFailure } from './request';
import { VersionStore } from './version.store';

/** Where a file's parts stand: arrived, on the way (or not asked for yet), or failed. */
export type FileLoad = 'loaded' | 'loading' | 'failed';

/**
 * What has arrived of a version's files (lean-version-index D7): their parts, the `FileParts` source that
 * `readTarget` takes, and the paths whose load failed. A new value whenever a file arrives or fails, so views that
 * read it as an input recompute.
 */
export interface LoadedFiles {
  readonly parts: FileParts;
  readonly failed: (path: string) => boolean;
}

/** Nothing loaded: what views show before a version is on screen, and what specs of skeleton views pass. */
export const NO_FILES: LoadedFiles = {
  parts: () => undefined,
  failed: () => false,
};

/** Where a file stands in `files`. */
export const fileLoad = (files: LoadedFiles, path: string): FileLoad =>
  files.parts(path) !== undefined
    ? 'loaded'
    : files.failed(path)
      ? 'failed'
      : 'loading';

/** A version's files by key: `<id>/<n>`. */
type ByVersion<T> = Readonly<Record<string, Readonly<Record<string, T>>>>;

interface FilePartsState {
  /** The parts that have arrived, per version and path. */
  readonly parts: ByVersion<FilePart>;
  /** The loads that failed, per version and path. */
  readonly failed: ByVersion<RequestFailure>;
}

const versionKey = (id: string, n: number): string => `${id}/${n}`;

/** The requests that make up a file's parts: its diff and the contents the summary says are bundled. */
const fetchPart = async (
  api: ApiClient,
  index: VersionIndex,
  id: string,
  n: number,
  path: string,
): Promise<FilePart | RequestFailure | undefined> => {
  const file = index.files.find((f) => f.path === path);
  if (file === undefined) {
    if (!index.contextFiles.some((c) => c.path === path)) return undefined;
    const text = await api.getText(
      apiPaths.versionFile(id, n, contextPath(path)),
    );
    return text.ok ? { contents: { new: text.value } } : text.error;
  }
  const [diff, old, after] = await Promise.all([
    api.get(apiPaths.versionDiff(id, n, file.path), fileDiffAnswerSchema),
    file.lines.old === undefined
      ? undefined
      : api.getText(
          apiPaths.versionFile(
            id,
            n,
            `files/before/${file.oldPath ?? file.path}`,
          ),
        ),
    file.lines.new === undefined
      ? undefined
      : api.getText(apiPaths.versionFile(id, n, `files/after/${file.path}`)),
  ]);
  if (!diff.ok) return diff.error;
  if (old?.ok === false) return old.error;
  if (after?.ok === false) return after.error;
  return {
    diff: diff.value.diff,
    contents: {
      ...(old === undefined ? {} : { old: old.value }),
      ...(after === undefined ? {} : { new: after.value }),
    },
  };
};

const isFailure = (value: FilePart | RequestFailure): value is RequestFailure =>
  'code' in value && 'kind' in value;

/**
 * The files of the version on screen as they are loaded (lean-version-index D7): `load(path)` fetches a touched
 * file's diff (`versions/:n/diff/<path>`) with its before- and after-content, or a context file's content, once per
 * version and path (a second call while it is on the way shares the first), and keeps it for the page's life.
 * {@link files} is what the views read: the `FileParts` of the version shown and the failed paths. A failed load
 * is tried again on the next `load`. Provided by the change page, next to the {@link VersionStore} it follows.
 */
export const FilePartsStore = signalStore(
  withState<FilePartsState>({ parts: {}, failed: {} }),
  withProps(() => ({
    /** The loads on the way, by `<id>/<n>` and path. */
    _pending: new Map<string, Promise<boolean>>(),
    _version: inject(VersionStore),
  })),
  withComputed((store) => ({
    /** The version shown's files as they have arrived. */
    files: computed<LoadedFiles>(() => {
      const id = store._version.id();
      const n = store._version.number();
      if (id === null || n === null) return NO_FILES;
      const key = versionKey(id, n);
      const parts = store.parts()[key] ?? {};
      const failed = store.failed()[key] ?? {};
      return {
        parts: (path) => parts[path],
        failed: (path) => failed[path] !== undefined,
      };
    }),
  })),
  withMethods((store, api = inject(ApiClient)) => ({
    /**
     * Loads one file of the version shown (a touched file by its path after the change, or a context file); true
     * once its parts are here. A path the version has neither as a touched nor as a context file loads nothing.
     */
    load(path: string): Promise<boolean> {
      const id = store._version.id();
      const n = store._version.number();
      const index = store._version.index();
      if (id === null || n === null || index === null)
        return Promise.resolve(false);
      const key = versionKey(id, n);
      if (store.parts()[key]?.[path] !== undefined)
        return Promise.resolve(true);
      const pending = `${key}\n${path}`;
      const running = store._pending.get(pending);
      if (running !== undefined) return running;
      const loading = fetchPart(api, index, id, n, path).then((part) => {
        store._pending.delete(pending);
        if (part === undefined) return false;
        const { [path]: _gone, ...stillFailed } = store.failed()[key] ?? {};
        if (isFailure(part)) {
          patchState(store, {
            failed: {
              ...store.failed(),
              [key]: { ...stillFailed, [path]: part },
            },
          });
          return false;
        }
        patchState(store, {
          parts: {
            ...store.parts(),
            [key]: { ...store.parts()[key], [path]: part },
          },
          failed: { ...store.failed(), [key]: stillFailed },
        });
        return true;
      });
      store._pending.set(pending, loading);
      return loading;
    },
  })),
);
