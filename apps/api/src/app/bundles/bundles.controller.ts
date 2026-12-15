import { Readable } from 'node:stream';

import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';

import {
  bundleIdSchema,
  bundleListQuerySchema,
  statusBodySchema,
  webPath,
  type Author,
  type BundleDetail,
  type BundleList,
  type PublishAnswer,
} from '@changebook/format/contract';

import { apiError, notFound } from '../../lib/api-error.js';
import type { ServerConfig } from '../../lib/env.js';
import { EVENT_SINK, type EventSink } from '../../lib/event-sink.js';
import { parseOr400 } from '../../lib/parse.js';
import { Authenticated, CurrentAuthor } from '../auth/authenticated.js';
import { SERVER_CONFIG } from '../server-config.js';
import { publishVersion, receiveUpload, type Refusal } from './publish.js';
import { setStatus } from './status.js';
import { BUNDLE_STORE, type BundleStore } from './store.js';
import { detailOf, listBundles } from './views.js';

/** The media types the archive may come as. */
export const ARCHIVE_TYPES = ['application/gzip', 'application/x-gzip'];

const mediaType = (header: string | undefined): string =>
  (header ?? '').split(';')[0]?.trim().toLowerCase() ?? '';

const refusalError = (refusal: Refusal): Error =>
  apiError(refusal.status, refusal.code, refusal.message, refusal.details);

/** A path's bundle id, 404 when it cannot be one. */
export const checkedId = (id: string): string => {
  if (!bundleIdSchema.safeParse(id).success) throw notFound('no such change');
  return id;
};

/** The routes of changes: list, details, publish, status, delete (add-api D2, D3, D4, D11). */
@Authenticated()
@Controller('bundles')
export class BundlesController {
  constructor(
    @Inject(BUNDLE_STORE) private readonly store: BundleStore,
    @Inject(SERVER_CONFIG) private readonly config: ServerConfig,
    @Inject(EVENT_SINK) private readonly events: EventSink,
  ) {}

  @Get()
  list(@Query() query: unknown): BundleList {
    const parsed = parseOr400(bundleListQuerySchema, query);
    return { bundles: [...listBundles(this.store.list(), parsed)] };
  }

  @Get(':id')
  detail(@Param('id') id: string): BundleDetail {
    const record = this.store.get(checkedId(id));
    if (record === undefined) throw notFound('no such change');
    return detailOf(record);
  }

  @Post(':id/versions')
  @HttpCode(201)
  async publish(
    @Param('id') id: string,
    @Req() request: FastifyRequest,
    @CurrentAuthor() author: Author,
  ): Promise<PublishAnswer> {
    if (!bundleIdSchema.safeParse(id).success)
      throw apiError(400, 'invalid-id', 'not a bundle id');
    const body = request.body;
    if (
      !ARCHIVE_TYPES.includes(mediaType(request.headers['content-type'])) ||
      !(body instanceof Readable)
    )
      throw apiError(
        415,
        'unsupported-media-type',
        'the body must be the archive as application/gzip',
      );
    const limit = this.config.limits.archiveBytes;
    const length = Number(request.headers['content-length'] ?? Number.NaN);
    if (length > limit)
      throw apiError(
        413,
        'too-large',
        `the archive is larger than ${limit} bytes`,
        { limit },
      );
    const upload = await receiveUpload(body, this.store.layout.tmp, limit);
    if (!upload.ok) throw refusalError(upload.error);
    const published = await publishVersion(this.store, {
      id,
      upload: upload.value,
      publisher: author,
      limits: this.config.limits,
      now: new Date(),
    });
    if (!published.ok) throw refusalError(published.error);
    const { version, warnings, created, statusBefore, status } =
      published.value;
    if (created) this.events.emit({ type: 'bundle-created', id });
    this.events.emit({ type: 'version-published', id, version });
    if (statusBefore !== undefined && statusBefore !== status)
      this.events.emit({ type: 'status-changed', id, status });
    return {
      id,
      version,
      url: `${request.protocol}://${request.host}${webPath(id, version)}`,
      warnings: [...warnings],
    };
  }

  @Patch(':id')
  async status(
    @Param('id') id: string,
    @Req() request: FastifyRequest,
    @CurrentAuthor() author: Author,
  ): Promise<BundleDetail> {
    const { status } = parseOr400(statusBodySchema, request.body);
    const change = await setStatus(this.store, checkedId(id), status, author);
    const record = this.store.get(id);
    if (change === undefined || record === undefined)
      throw notFound('no such change');
    if (change.before !== change.after)
      this.events.emit({ type: 'status-changed', id, status: change.after });
    return detailOf(record);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(
    @Param('id') id: string,
    @Query() query: Readonly<Record<string, unknown>>,
  ): Promise<void> {
    checkedId(id);
    if (query['confirm'] !== id)
      throw apiError(
        400,
        'confirm-mismatch',
        'confirm must repeat the id of the change',
      );
    if (!(await this.store.remove(id))) throw notFound('no such change');
    this.events.emit({ type: 'bundle-deleted', id });
  }
}
