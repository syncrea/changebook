import { createGunzip, gzipSync } from 'node:zlib';

import type { BundleFiles } from '../files.js';
import { LIMITS, type Limits } from '../limits.js';
import { err, ok, type Result } from '../result.js';
import { packProblem, readTar, writeTar, type ArchiveError } from './tar.js';

/** The byte of a gzip header that names the system it was written on: set to "unknown" for equal bytes everywhere. */
const GZIP_OS_BYTE = 9;

/**
 * Packs a bundle into its archive (add-bundle-format D3): a gzip'd ustar of the files without a leading
 * folder, deterministic, so the same bundle always gives the same bytes.
 */
export const packBundle = (
  files: BundleFiles,
  limits: Limits = LIMITS,
): Result<Uint8Array, string> => {
  const problem = packProblem(files, limits);
  if (problem !== undefined) return err(problem);
  const gz = gzipSync(writeTar(files), { level: 9 });
  gz[GZIP_OS_BYTE] = 255;
  return ok(new Uint8Array(gz.buffer, gz.byteOffset, gz.byteLength));
};

/**
 * Reads a bundle's archive into a file map, streaming the gunzip with the limits (compressed and unpacked
 * size) and refusing, before anything is written anywhere, every entry D3 does not allow.
 */
export const readArchive = async (
  input: AsyncIterable<Uint8Array> | Uint8Array,
  limits: Limits = LIMITS,
): Promise<Result<BundleFiles, ArchiveError>> => {
  const gunzip = createGunzip();
  const chunks: Buffer[] = [];
  let unpacked = 0;
  let compressed = 0;
  let refused: ArchiveError | undefined;
  const done = new Promise<void>((resolve) => {
    gunzip.on('data', (chunk: Buffer) => {
      unpacked += chunk.length;
      // The tar's own headers and padding count as well: one header block per entry at most adds 512 bytes each.
      if (unpacked > limits.unpackedBytes + (limits.entries + 2) * 1024) {
        refused ??= {
          code: 'too-large',
          message: `the bundle unpacks to more than ${limits.unpackedBytes} bytes`,
          limit: limits.unpackedBytes,
        };
        gunzip.destroy();
        resolve();
        return;
      }
      chunks.push(chunk);
    });
    gunzip.on('end', () => resolve());
    gunzip.on('close', () => resolve());
    gunzip.on('error', (error: Error) => {
      refused ??= {
        code: 'archive-corrupt',
        message: `not a gzip archive: ${error.message}`,
      };
      resolve();
    });
  });
  const feed = async (): Promise<void> => {
    const source = input instanceof Uint8Array ? [input] : input;
    for await (const chunk of source) {
      if (refused !== undefined || gunzip.destroyed) return;
      compressed += chunk.length;
      if (compressed > limits.archiveBytes) {
        refused ??= {
          code: 'too-large',
          message: `the archive is larger than ${limits.archiveBytes} bytes`,
          limit: limits.archiveBytes,
        };
        gunzip.destroy();
        return;
      }
      if (!gunzip.write(chunk))
        await new Promise<void>((resolve) => {
          gunzip.once('drain', resolve);
          gunzip.once('close', resolve);
        });
    }
    gunzip.end();
  };
  await Promise.all([feed(), done]);
  if (refused !== undefined) return err(refused);
  return readTar(Buffer.concat(chunks), limits);
};
