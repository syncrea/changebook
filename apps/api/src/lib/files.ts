import { randomBytes } from 'node:crypto';
import { open, rename, rm } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

/** A random name part for temporary files and folders. */
export const randomName = (): string => randomBytes(8).toString('hex');

/**
 * Writes a file so that readers see the old or the new content, never a part: a temporary file next to it,
 * flushed, then renamed over it.
 */
export const writeAtomic = async (
  path: string,
  data: string | Uint8Array,
  mode = 0o644,
): Promise<void> => {
  const temp = join(dirname(path), `.${basename(path)}.${randomName()}.tmp`);
  const handle = await open(temp, 'wx', mode);
  try {
    await handle.writeFile(data);
    await handle.sync();
  } finally {
    await handle.close();
  }
  try {
    await rename(temp, path);
  } catch (error) {
    await rm(temp, { force: true });
    throw error;
  }
};

/**
 * Appends one line (a newline is added) and flushes it to the disk before returning. When the file does not end
 * with a newline (a write cut short by a crash), the new line still starts on a line of its own.
 */
export const appendLine = async (path: string, line: string): Promise<void> => {
  const handle = await open(path, 'a+', 0o644);
  try {
    const { size } = await handle.stat();
    let lead = '';
    if (size > 0) {
      const last = Buffer.alloc(1);
      await handle.read(last, 0, 1, size - 1);
      if (last[0] !== 0x0a) lead = '\n';
    }
    await handle.write(`${lead}${line}\n`);
    await handle.sync();
  } finally {
    await handle.close();
  }
};

/** A mutex per key, for one process: work under the same key runs one after the other. */
export interface KeyedLock {
  /** Runs `work` once every earlier work under `key` has finished; answers what it answers. */
  readonly run: <T>(key: string, work: () => Promise<T>) => Promise<T>;
}

/** A {@link KeyedLock} that keeps no entry for keys nobody waits on. */
export const createKeyedLock = (): KeyedLock => {
  const tails = new Map<string, Promise<unknown>>();
  return {
    run: <T>(key: string, work: () => Promise<T>): Promise<T> => {
      const before = tails.get(key) ?? Promise.resolve();
      const result = before.then(work, work);
      const tail = result.then(
        () => undefined,
        () => undefined,
      );
      tails.set(key, tail);
      void tail.then(() => {
        if (tails.get(key) === tail) tails.delete(key);
      });
      return result;
    },
  };
};
