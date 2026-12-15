import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import type { Finding } from '@changebook/format';
import { packBundle } from '@changebook/format/archive';
import {
  apiPaths,
  bundleDetailSchema,
  invalidBundleDetailsSchema,
  publishAnswerSchema,
  type BundleDetail,
  type PublishAnswer,
} from '@changebook/format/contract';

import {
  folderDigest,
  readBundleRecord,
  readState,
  updateState,
  writeBundleRecord,
  type BundleFolder,
  type BundleRecord,
} from '../lib/bundle-folder.js';
import { createClient, ServerError, type Client } from '../lib/client.js';
import { EXIT, fail, type Context } from '../lib/context.js';
import { checkedFiles, findingLine } from './check.js';
import { phaseOfRecord } from './phase.js';

/** The options of `changebook publish`. */
export interface PublishOptions {
  readonly note?: string;
  readonly noteFile?: string;
  readonly draft?: boolean;
  readonly json?: boolean;
  readonly server?: string;
}

/** The change on the server, or `undefined` when it is new. */
export const bundleOnServer = async (
  client: Client,
  id: string,
): Promise<BundleDetail | undefined> =>
  (
    await client.call('GET', apiPaths.bundle(id), {
      schema: bundleDetailSchema,
      allow: [404],
    })
  ).data;

const noteOf = async (
  ctx: Context,
  options: PublishOptions,
  record: BundleRecord,
): Promise<string | undefined> => {
  if (options.note !== undefined && options.noteFile !== undefined)
    fail(EXIT.usage, 'give --note or --note-file, not both');
  if (options.note !== undefined) return options.note;
  if (options.noteFile !== undefined)
    return (await readFile(resolve(ctx.cwd, options.noteFile), 'utf8')).trim();
  return typeof record['versionNote'] === 'string' &&
    record['versionNote'] !== ''
    ? record['versionNote']
    : undefined;
};

/** The record as it is published: its version, note, status and time. */
export const prepareRecord = (
  record: BundleRecord,
  version: number,
  note: string | undefined,
  draft: boolean,
  now: Date,
): BundleRecord => {
  if (version >= 2 && note === undefined)
    fail(
      EXIT.usage,
      `version ${version} needs a note on what changed: --note <text> or --note-file <file>`,
    );
  const { versionNote: _drop, ...rest } = record;
  return {
    ...rest,
    version,
    createdAt: now.toISOString().replace(/\.\d{3}Z$/, 'Z'),
    ...(draft ? { status: 'draft' } : {}),
    ...(note === undefined ? {} : { versionNote: note }),
  };
};

/** The findings of 400 `invalid-bundle`, none for another refusal. */
const findingsOf = (error: ServerError): readonly Finding[] => {
  if (error.code !== 'invalid-bundle') return [];
  const parsed = invalidBundleDetailsSchema.safeParse(error.details);
  return parsed.success ? parsed.data.findings : [];
};

/** Turns the server's refusals of a publish into what an agent can act on. */
const explainRefusal = async (
  ctx: Context,
  client: Client,
  id: string,
  error: ServerError,
): Promise<never> => {
  if (error.code === 'version-conflict') {
    const detail = await bundleOnServer(client, id);
    const latest = detail?.versions.at(-1);
    return fail(
      EXIT.refused,
      `version ${latest?.version ?? '?'} of ${id} was published by ${latest?.publisher ?? 'someone else'} in the meantime: \`changebook pull\` it, then add your work again`,
    );
  }
  for (const finding of findingsOf(error)) ctx.err(findingLine(finding));
  throw error;
};

/**
 * One holder at a time (add-plan-phase D9): refuses (exit 1) when the server has a version after the one this folder
 * last published or pulled, or when the folder never synced with this server and the id exists there.
 */
export const guardHolder = async (
  folder: BundleFolder,
  server: string,
  detail: BundleDetail | undefined,
): Promise<void> => {
  if (detail === undefined) return;
  const state = await readState(folder.dir);
  const synced =
    state.server === undefined || state.server === server
      ? state.version
      : undefined;
  if (synced !== undefined && synced >= detail.latestVersion) return;
  const latest = detail.versions.find(
    (v) => v.version === detail.latestVersion,
  );
  const who = latest?.publisher ?? 'someone else';
  const pullIt = `\`changebook pull ${folder.id}\` to continue from it (it will not overwrite this folder's unpublished work without --force), or stop and ask`;
  fail(
    EXIT.refused,
    synced === undefined
      ? `v${detail.latestVersion} of ${folder.id} was published by ${who}, and this folder never published or pulled ${folder.id}: ${pullIt}`
      : `v${detail.latestVersion} of ${folder.id} was published by ${who} after this folder's v${synced}: ${pullIt}`,
  );
};

/** The hint after an approved plan (add-plan-phase D3): the folder still says `plan`, the server approved a plan. */
export const planHint = (
  ctx: Context,
  record: BundleRecord,
  detail: BundleDetail | undefined,
): void => {
  if (phaseOfRecord(record) !== 'plan' || detail?.approvedVersion === undefined)
    return;
  const approved = detail.versions.find(
    (v) => v.version === detail.approvedVersion,
  );
  if (approved?.phase === 'plan')
    ctx.err(
      `hint: the plan was approved in v${approved.version}: \`changebook phase build\` before publishing the build`,
    );
};

/** `changebook publish` (D9): the next version, checked, packed and uploaded, with its answers. */
export const publish = async (
  ctx: Context,
  folder: BundleFolder,
  options: PublishOptions,
): Promise<void> => {
  const record = await readBundleRecord(folder.dir);
  const note = await noteOf(ctx, options, record);
  const client = await createClient(ctx, options.server);
  const meta = await client.meta();
  if (
    typeof record['format'] === 'number' &&
    !meta.formats.includes(record['format'])
  )
    fail(
      EXIT.refused,
      `the server reads bundle formats ${meta.formats.join(', ')}, not ${record['format']}: update the server`,
    );
  const detail = await bundleOnServer(client, folder.id);
  await guardHolder(folder, client.server, detail);
  planHint(ctx, record, detail);
  const version = (detail?.latestVersion ?? 0) + 1;
  await writeBundleRecord(
    folder.dir,
    prepareRecord(record, version, note, options.draft === true, new Date()),
  );
  const files = await checkedFiles(ctx, folder, {
    limits: meta.limits,
    printWarnings: false,
    print: options.json === true ? ctx.err : ctx.out,
  });
  const archive = packBundle(files, meta.limits);
  if (!archive.ok) return fail(EXIT.refused, archive.error);
  let answer;
  try {
    answer = await client.call('POST', apiPaths.versions(folder.id), {
      raw: { bytes: archive.value, type: 'application/gzip' },
      schema: publishAnswerSchema,
    });
  } catch (error) {
    if (error instanceof ServerError)
      return explainRefusal(ctx, client, folder.id, error);
    throw error;
  }
  const published = answer.data as PublishAnswer;
  const url = new URL(published.url, `${client.server}/`).href;
  const {
    addresses: _a,
    versionNote: _n,
    ...next
  } = await readBundleRecord(folder.dir);
  await writeBundleRecord(folder.dir, next);
  await updateState(folder.dir, {
    server: client.server,
    version: published.version,
    digest: await folderDigest(folder.dir),
  });
  for (const warning of published.warnings) ctx.err(findingLine(warning));
  ctx.out(
    options.json === true
      ? JSON.stringify({ ...published, url }, null, 2)
      : `published ${folder.id} v${published.version}: ${url}`,
  );
};
