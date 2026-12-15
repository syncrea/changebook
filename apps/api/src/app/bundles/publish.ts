import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { Transform, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import {
  checkBundle,
  err,
  indexBundle,
  ok,
  passes,
  type Finding,
  type Limits,
  type Result,
} from '@changebook/format';
import { readArchive } from '@changebook/format/archive';
import type {
  ApiErrorCode,
  Author,
  BundleStatus,
} from '@changebook/format/contract';

import { randomName } from '../../lib/files.js';
import {
  addressProblem,
  EMPTY_STATE,
  isClosed,
  latestVersion,
} from './fold.js';
import { replyId, type BundleStore } from './store.js';

/** A publish that was refused, in the contract's error shape with its HTTP status. */
export interface Refusal {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly message: string;
  readonly details?: unknown;
}

/** An upload received into `tmp/`. */
export interface Upload {
  readonly path: string;
  readonly size: number;
  readonly sha256: string;
}

const tooLarge = (limit: number): Refusal => ({
  status: 413,
  code: 'too-large',
  message: `the archive is larger than ${limit} bytes`,
  details: { limit },
});

class OverLimit extends Error {}

/**
 * Streams a request body into a temporary file of `tmpDir` (D2 step 1), counting and hashing it; stops with 413 as
 * soon as it passes `limit` bytes, so a too large body is never read to its end.
 */
export const receiveUpload = async (
  body: Readable,
  tmpDir: string,
  limit: number,
): Promise<Result<Upload, Refusal>> => {
  const path = join(tmpDir, `upload-${randomName()}.tar.gz`);
  const hash = createHash('sha256');
  let size = 0;
  const count = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      size += chunk.length;
      if (size > limit) {
        done(new OverLimit());
        return;
      }
      hash.update(chunk);
      done(null, chunk);
    },
  });
  try {
    await pipeline(body, count, createWriteStream(path, { flags: 'wx' }));
  } catch (error) {
    await rm(path, { force: true });
    if (error instanceof OverLimit) return err(tooLarge(limit));
    throw error;
  }
  return ok({ path, size, sha256: hash.digest('hex') });
};

/** What a publish asks for. */
export interface PublishRequest {
  /** The id of the path (`/api/bundles/:id/versions`). */
  readonly id: string;
  readonly upload: Upload;
  readonly publisher: Author;
  readonly limits: Limits;
  readonly now: Date;
}

/** A stored version. */
export interface Published {
  readonly version: number;
  readonly warnings: readonly Finding[];
  /** The first version of a new id. */
  readonly created: boolean;
  /** The status before, when the change had versions. */
  readonly statusBefore?: BundleStatus;
  readonly status: BundleStatus;
}

/**
 * Reads, checks and stores an uploaded archive as the next version (D2 steps 2–4): all or nothing. The upload's
 * file is moved into place or removed.
 */
export const publishVersion = async (
  store: BundleStore,
  request: PublishRequest,
): Promise<Result<Published, Refusal>> => {
  const { id, upload, limits } = request;
  try {
    const read = await readArchive(createReadStream(upload.path), limits);
    if (!read.ok)
      return err(
        read.error.code === 'too-large'
          ? tooLarge(read.error.limit ?? limits.archiveBytes)
          : {
              status: 400,
              code: 'invalid-archive',
              message: read.error.message,
              details: { reason: read.error.code },
            },
      );
    const files = read.value;
    // Only the skeleton is kept (lean-version-index D1): the file map and its parts go once the version is stored.
    const { index } = indexBundle(files);
    const findings = checkBundle(files, { limits, index });
    if (!passes(findings) || index.bundle === undefined)
      return err({
        status: 400,
        code: 'invalid-bundle',
        message: 'the bundle has errors',
        details: { findings },
      });
    const bundle = index.bundle;
    if (bundle.id !== id)
      return err({
        status: 400,
        code: 'id-mismatch',
        message: `bundle.json names ${bundle.id}, the path ${id}`,
      });
    const warnings = findings.filter((f) => f.severity === 'warning');

    return await store.transact(id, async (tx) => {
      const state = tx.record()?.state;
      const latest = state === undefined ? 0 : latestVersion(state);
      if (bundle.version !== latest + 1)
        return err({
          status: 409,
          code: 'version-conflict',
          message: `the next version of ${id} is ${latest + 1}`,
          details: { latest },
        });
      if (state !== undefined && isClosed(state.status))
        return err({
          status: 409,
          code: 'bundle-closed',
          message: `${id} is ${state.status}`,
        });
      const addresses = bundle.addresses ?? [];
      const problem = addressProblem(
        state ?? EMPTY_STATE,
        addresses.map((a) => a.comment),
      );
      if (problem !== undefined)
        return err({
          status: 422,
          code: problem.code,
          message: `comment ${problem.comment} is ${problem.code === 'unknown-comment' ? 'not on this change' : 'not open'}`,
          details: { comment: problem.comment },
        });
      const at = request.now.toISOString();
      await tx.commitVersion({
        files,
        archivePath: upload.path,
        index,
        meta: {
          publishedAt: at,
          sha256: upload.sha256,
          size: upload.size,
          publisher: request.publisher,
          warnings,
        },
        entry: {
          type: 'version-published',
          at,
          author: request.publisher,
          version: bundle.version,
          status: bundle.status,
          addresses: addresses.map((a) => ({
            comment: a.comment,
            reply: replyId(),
            body: a.reply,
          })),
        },
      });
      return ok({
        version: bundle.version,
        warnings,
        created: state === undefined,
        ...(state === undefined ? {} : { statusBefore: state.status }),
        status: bundle.status,
      });
    });
  } finally {
    await rm(upload.path, { force: true });
  }
};
