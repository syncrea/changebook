import { pathBytes, unsafePathReason, type BundleFiles } from '../files.js';
import type { Limits } from '../limits.js';
import { err, ok, type Result } from '../result.js';

const BLOCK = 512;
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

/** Why an archive was refused. */
export interface ArchiveError {
  readonly code:
    | 'too-large'
    | 'too-many-entries'
    | 'archive-entry-type'
    | 'archive-path'
    | 'archive-duplicate'
    | 'archive-truncated'
    | 'archive-corrupt';
  readonly message: string;
  /** The limit that was hit, for `too-large` and `too-many-entries`. */
  readonly limit?: number;
}

const writeString = (
  block: Uint8Array,
  offset: number,
  length: number,
  text: string,
): void => {
  block.set(encoder.encode(text).subarray(0, length), offset);
};

const writeOctal = (
  block: Uint8Array,
  offset: number,
  length: number,
  value: number,
): void => {
  writeString(
    block,
    offset,
    length,
    `${value.toString(8).padStart(length - 1, '0')}\0`,
  );
};

/** Splits a path over ustar's `prefix` (155 bytes) and `name` (100 bytes) at a `/`. */
const splitPath = (path: string): readonly [string, string] | undefined => {
  if (pathBytes(path) <= 100) return ['', path];
  for (let at = path.indexOf('/'); at !== -1; at = path.indexOf('/', at + 1)) {
    const prefix = path.slice(0, at);
    const name = path.slice(at + 1);
    if (pathBytes(prefix) <= 155 && pathBytes(name) <= 100)
      return [prefix, name];
  }
  return undefined;
};

const header = (path: string, type: '0' | '5', size: number): Uint8Array => {
  const split = splitPath(path);
  if (split === undefined)
    throw new Error(`${path} does not fit a ustar header`);
  const block = new Uint8Array(BLOCK);
  writeString(block, 0, 100, split[1]);
  writeOctal(block, 100, 8, type === '5' ? 0o755 : 0o644);
  writeOctal(block, 108, 8, 0);
  writeOctal(block, 116, 8, 0);
  writeOctal(block, 124, 12, size);
  writeOctal(block, 136, 12, 0);
  block.fill(0x20, 148, 156);
  writeString(block, 156, 1, type);
  writeString(block, 257, 6, 'ustar\0');
  writeString(block, 263, 2, '00');
  writeString(block, 345, 155, split[0]);
  const sum = block.reduce((total, byte) => total + byte, 0);
  writeString(block, 148, 8, `${sum.toString(8).padStart(6, '0')}\0 `);
  return block;
};

/** The folders a set of file paths lives in, each with a trailing `/`. */
const foldersOf = (paths: readonly string[]): readonly string[] => {
  const folders = new Set<string>();
  for (const path of paths) {
    const parts = path.split('/');
    for (let i = 1; i < parts.length; i++)
      folders.add(`${parts.slice(0, i).join('/')}/`);
  }
  return [...folders];
};

/** Why a bundle cannot be packed, before any byte is written. */
export const packProblem = (
  files: BundleFiles,
  limits: Limits,
): string | undefined => {
  for (const path of files.keys()) {
    const unsafe = unsafePathReason(path);
    if (unsafe !== undefined) return `${JSON.stringify(path)}: ${unsafe}`;
    if (pathBytes(path) > limits.pathBytes || splitPath(path) === undefined)
      return `${path} is longer than an archive path may be`;
  }
  return undefined;
};

/** Writes a ustar archive of the files: folders and files sorted by path, 0755/0644, owner 0, mtime 0. */
export const writeTar = (files: BundleFiles): Uint8Array => {
  const entries = [
    ...foldersOf([...files.keys()]).map((path) => ({ path, bytes: undefined })),
    ...[...files].map(([path, bytes]) => ({ path, bytes })),
  ].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const blocks: Uint8Array[] = [];
  for (const entry of entries) {
    if (entry.bytes === undefined) {
      blocks.push(header(entry.path, '5', 0));
      continue;
    }
    blocks.push(header(entry.path, '0', entry.bytes.length), entry.bytes);
    const padding = (BLOCK - (entry.bytes.length % BLOCK)) % BLOCK;
    if (padding > 0) blocks.push(new Uint8Array(padding));
  }
  blocks.push(new Uint8Array(BLOCK * 2));
  const out = new Uint8Array(blocks.reduce((sum, b) => sum + b.length, 0));
  let at = 0;
  for (const block of blocks) {
    out.set(block, at);
    at += block.length;
  }
  return out;
};

const readString = (
  block: Uint8Array,
  offset: number,
  length: number,
): string | undefined => {
  const field = block.subarray(offset, offset + length);
  const end = field.indexOf(0);
  try {
    return decoder.decode(end === -1 ? field : field.subarray(0, end));
  } catch {
    return undefined;
  }
};

const readOctal = (
  block: Uint8Array,
  offset: number,
  length: number,
): number | undefined => {
  const text = (readString(block, offset, length) ?? '').trim();
  return /^[0-7]+$/.test(text) ? parseInt(text, 8) : undefined;
};

const refuse = (
  code: ArchiveError['code'],
  message: string,
  limit?: number,
): Result<never, ArchiveError> =>
  err({ code, message, ...(limit === undefined ? {} : { limit }) });

interface Entry {
  readonly path: string;
  readonly type: 'file' | 'folder';
  readonly size: number;
}

const readHeader = (block: Uint8Array): Result<Entry, ArchiveError> => {
  const stored = readOctal(block, 148, 8);
  const copy = block.slice();
  copy.fill(0x20, 148, 156);
  if (
    stored === undefined ||
    stored !== copy.reduce((sum, byte) => sum + byte, 0)
  )
    return refuse('archive-corrupt', 'a header checksum does not match');
  const flag = String.fromCharCode(block[156] ?? 0);
  if (flag !== '0' && flag !== '\0' && flag !== '5')
    return refuse(
      'archive-entry-type',
      `an entry of type ${JSON.stringify(flag)}: only files and folders are accepted`,
    );
  const name = readString(block, 0, 100);
  const prefix = readString(block, 345, 155);
  const size = readOctal(block, 124, 12);
  if (name === undefined || prefix === undefined)
    return refuse('archive-path', 'a path that is not UTF-8');
  if (size === undefined)
    return refuse('archive-corrupt', 'an entry without a size');
  const full = prefix === '' ? name : `${prefix}/${name}`;
  const path = full.replace(/^\.\//, '').replace(/\/$/, '');
  return ok({ path, type: flag === '5' ? 'folder' : 'file', size });
};

/** Reads a ustar archive, refusing links, devices, unsafe paths, duplicates and anything over the limits. */
export const readTar = (
  tar: Uint8Array,
  limits: Limits,
): Result<BundleFiles, ArchiveError> => {
  const files = new Map<string, Uint8Array>();
  const seen = new Set<string>();
  let at = 0;
  let total = 0;
  for (;;) {
    if (at + BLOCK > tar.length)
      return refuse('archive-truncated', 'the archive ends inside a header');
    const block = tar.subarray(at, at + BLOCK);
    if (block.every((byte) => byte === 0)) return ok(files);
    const entry = readHeader(block);
    if (!entry.ok) return entry;
    const { path, type, size } = entry.value;
    if (seen.size + 1 > limits.entries)
      return refuse(
        'too-many-entries',
        `more than ${limits.entries} entries`,
        limits.entries,
      );
    if (path !== '' && path !== '.') {
      const unsafe = unsafePathReason(path);
      if (unsafe !== undefined)
        return refuse('archive-path', `${JSON.stringify(path)}: ${unsafe}`);
      if (pathBytes(path) > limits.pathBytes)
        return refuse(
          'archive-path',
          `${path} is longer than ${limits.pathBytes} bytes`,
        );
      if (seen.has(path))
        return refuse('archive-duplicate', `${path} is in the archive twice`);
      seen.add(path);
    }
    at += BLOCK;
    if (type === 'folder') continue;
    total += size;
    if (total > limits.unpackedBytes)
      return refuse(
        'too-large',
        `the bundle unpacks to more than ${limits.unpackedBytes} bytes`,
        limits.unpackedBytes,
      );
    if (at + size > tar.length)
      return refuse('archive-truncated', `the archive ends inside ${path}`);
    files.set(path, new Uint8Array(tar.subarray(at, at + size)));
    at += Math.ceil(size / BLOCK) * BLOCK;
  }
};
