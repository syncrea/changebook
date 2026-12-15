import { createReadStream } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import {
  Controller,
  Get,
  Inject,
  Param,
  Query,
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';

import {
  compareVersions,
  imageType,
  type Comparison,
} from '@changebook/format';
import {
  compareQuerySchema,
  versionParamSchema,
  type FileDiffAnswer,
  type VersionAnswer,
} from '@changebook/format/contract';

import { apiError, notFound } from '../../lib/api-error.js';
import { parseOr400 } from '../../lib/parse.js';
import { Authenticated } from '../auth/authenticated.js';
import { checkedId } from './bundles.controller.js';
import { readFileDiff, touchedFile } from './parts.js';
import { BUNDLE_STORE, type BundleStore, type VersionRecord } from './store.js';

/** The headers of every file of a version (D7): never sniffed, never run, cached for good. */
export const FILE_HEADERS: Readonly<Record<string, string>> = {
  'x-content-type-options': 'nosniff',
  'content-security-policy': "default-src 'none'; sandbox",
  'cache-control': 'private, max-age=31536000, immutable',
};

/** The media type a version's file is served as: an asset's checked image type, text otherwise. */
export const fileType = (path: string, bytes: Uint8Array): string => {
  const image = path.startsWith('assets/') ? imageType(bytes) : undefined;
  return image === undefined ? 'text/plain; charset=utf-8' : `image/${image}`;
};

/** The routes of one version: its data, its files, its archive; and the comparison of two (add-api D3, D7). */
@Authenticated()
@Controller('bundles/:id')
export class VersionsController {
  constructor(@Inject(BUNDLE_STORE) private readonly store: BundleStore) {}

  @Get('versions/:n')
  async version(
    @Param('id') id: string,
    @Param('n') n: string,
  ): Promise<VersionAnswer> {
    const [number, record] = this.versionOf(id, n);
    const index = await this.store.versionIndex(id, number);
    if (index === undefined) throw notFound('no such version');
    return { bundle: record.bundle, index, meta: record.meta };
  }

  /**
   * One touched file's diff (lean-version-index D3), parsed from its byte range in `changes.patch`. The path is
   * looked up in the version's file summaries, never joined onto the disk.
   */
  @Get('versions/:n/diff/*')
  async diff(
    @Param('id') id: string,
    @Param('n') n: string,
    @Param('*') path: string,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<FileDiffAnswer> {
    const [number] = this.versionOf(id, n);
    const index = await this.store.versionIndex(id, number);
    const file = index === undefined ? undefined : touchedFile(index, path);
    if (file === undefined)
      throw notFound('the version does not touch that file');
    const diff = await readFileDiff(
      this.store.layout.version(id, number),
      file,
    );
    if (diff === undefined)
      throw notFound('the version does not touch that file');
    void reply.header('cache-control', FILE_HEADERS['cache-control']);
    return { path: file.path, diff };
  }

  @Get('versions/:n/files/*')
  async file(
    @Param('id') id: string,
    @Param('n') n: string,
    @Param('*') path: string,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<Buffer> {
    const [number] = this.versionOf(id, n);
    // Only a path the version holds is read: the URL is looked up, never joined onto the disk.
    const paths = await this.store.versionPaths(id, number);
    if (paths?.has(path) !== true) throw notFound('no such file');
    const bytes = await readFile(
      join(this.store.layout.version(id, number), path),
    );
    void reply.headers({
      ...FILE_HEADERS,
      'content-type': fileType(path, bytes),
    });
    return bytes;
  }

  @Get('versions/:n/archive')
  archive(
    @Param('id') id: string,
    @Param('n') n: string,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): StreamableFile {
    const [number, record] = this.versionOf(id, n);
    void reply.header('cache-control', FILE_HEADERS['cache-control']);
    return new StreamableFile(
      createReadStream(this.store.layout.archive(id, number)),
      {
        type: 'application/gzip',
        length: record.meta.size,
        disposition: `attachment; filename="${id}-v${number}.tar.gz"`,
      },
    );
  }

  @Get('compare')
  async compare(
    @Param('id') id: string,
    @Query() query: unknown,
  ): Promise<Comparison> {
    const { from, to } = parseOr400(compareQuerySchema, query);
    const record = this.store.get(checkedId(id));
    if (record === undefined) throw notFound('no such change');
    if (from >= to)
      throw apiError(
        400,
        'not-older',
        `version ${from} is not older than ${to}`,
      );
    const [a, b, partsA, partsB] = await Promise.all([
      this.store.versionIndex(id, from),
      this.store.versionIndex(id, to),
      this.store.lazyContents(id, from),
      this.store.lazyContents(id, to),
    ]);
    if (
      a === undefined ||
      b === undefined ||
      partsA === undefined ||
      partsB === undefined
    )
      throw notFound('no such version');
    const between = [...record.versions.values()]
      .filter((v) => v.bundle.version > from && v.bundle.version < to)
      .map((v) => v.bundle);
    // Compare reads the contents of only the files whose hashes differ, one at a time (lean-version-index D5).
    const compared = compareVersions(
      { ...a, parts: partsA },
      { ...b, parts: partsB },
      between,
    );
    if (!compared.ok)
      throw apiError(400, compared.error.code, compared.error.message);
    return compared.value;
  }

  private versionOf(id: string, n: string): readonly [number, VersionRecord] {
    const number = versionParamSchema.safeParse(n);
    const record = this.store.get(checkedId(id));
    const version = number.success
      ? record?.versions.get(number.data)
      : undefined;
    if (!number.success || version === undefined)
      throw notFound('no such version');
    return [number.data, version];
  }
}
