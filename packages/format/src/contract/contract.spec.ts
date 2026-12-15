import type { z } from 'zod';

import { indexBundle } from '../index/build.js';
import { INDEX_VERSION } from '../index/types.js';
import { LIMITS } from '../limits.js';
import { planBundle } from '../testing/build-bundle.js';
import { loadExample, text } from '../testing/examples.js';
import {
  apiErrorSchema,
  apiEventSchema,
  bundleDetailSchema,
  bundleListQuerySchema,
  bundleListSchema,
  createCommentBodySchema,
  editCommentBodySchema,
  fileDiffAnswerSchema,
  API_ERROR_CODES,
  createdTokenSchema,
  createReviewBodySchema,
  createTokenBodySchema,
  loginBodySchema,
  loginCodeSchema,
  metaAnswerSchema,
  publishAnswerSchema,
  resolveBodySchema,
  reviewListSchema,
  reviewsQuerySchema,
  sessionAnswerSchema,
  statusBodySchema,
  threadListSchema,
  tokenListSchema,
  versionAnswerSchema,
} from './index.js';

const AT = '2026-12-14T10:02:00Z';
const owner = { name: 'Owner', kind: 'person' } as const;
const agent = { name: 'claude@box', kind: 'agent' } as const;
const review = {
  round: 1,
  version: 1,
  verdict: 'request-changes',
  author: owner,
  createdAt: AT,
  threads: ['c_7k2qm4xd9a'],
};
const summary = {
  id: 'hello-name',
  title: 'Greet someone by name',
  summary: 'x',
  repo: { name: 'hello', branch: 'feat/name' },
  status: 'in-review',
  latestVersion: 2,
  author: 'claude',
  createdAt: AT,
  updatedAt: AT,
  openThreads: 1,
  approvedVersion: 1,
};
const thread = {
  id: 'c_7k2qm4xd9a',
  anchor: {
    version: 1,
    target: 'walk:first/1',
    quote: { exact: 'falls back', prefix: 'and ', suffix: ' to' },
    snapshot: 'and falls back to world',
  },
  author: owner,
  body: 'Should an empty name fall back too?',
  createdAt: AT,
  draft: false,
  state: 'resolved',
  resolvedIn: 2,
  review: 1,
  replies: [
    {
      id: 'r_1',
      author: agent,
      body: 'Done.',
      createdAt: AT,
      kind: 'resolved',
      version: 2,
    },
  ],
  placement: { version: 2, result: 'moved', target: 'walk:first/2' },
};
const example = loadExample('hello-bundle');
const plan = planBundle();
const versionInfo = {
  version: 1,
  publishedAt: AT,
  publisher: 'claude@box',
  title: 't',
  addresses: [],
  base: 'a',
  head: 'b',
  files: 1,
  additions: 6,
  deletions: 3,
  warnings: 0,
};

const EXAMPLES: readonly [string, z.ZodType, Record<string, unknown>][] = [
  [
    'error',
    apiErrorSchema,
    {
      code: 'version-conflict',
      message: 'version 3 exists',
      details: { latest: 3 },
    },
  ],
  ['login', loginBodySchema, { passphrase: 'a long passphrase' }],
  ['login with a code', loginBodySchema, { code: 'cbl_x' }],
  ['login code', loginCodeSchema, { code: 'cbl_x', expiresAt: AT }],
  ['session', sessionAnswerSchema, { kind: 'token', name: 'claude@box' }],
  [
    'token body',
    createTokenBodySchema,
    { passphrase: 'a long passphrase', name: 'claude@box' },
  ],
  [
    'created token',
    createdTokenSchema,
    { id: 't_1', name: 'claude@box', token: 'cbt_x', createdAt: AT },
  ],
  [
    'tokens',
    tokenListSchema,
    {
      tokens: [
        { id: 't_1', name: 'claude@box', createdAt: AT, lastUsedAt: AT },
      ],
    },
  ],
  [
    'meta',
    metaAnswerSchema,
    {
      serverVersion: '0.1.0',
      apiVersion: 1,
      formats: [1],
      limits: { ...LIMITS },
    },
  ],
  [
    'list query',
    bundleListQuerySchema,
    { status: 'open', repo: 'hello', q: 'greet' },
  ],
  ['list', bundleListSchema, { bundles: [summary] }],
  [
    'detail',
    bundleDetailSchema,
    {
      ...summary,
      versions: [versionInfo],
      reviews: [review],
    },
  ],
  [
    'detail of a plan that turned into a build',
    bundleDetailSchema,
    {
      ...summary,
      phase: 'build',
      versions: [
        { ...versionInfo, phase: 'plan' },
        { ...versionInfo, version: 2, phase: 'build' },
      ],
      reviews: [review],
    },
  ],
  [
    'publish',
    publishAnswerSchema,
    {
      id: 'hello-name',
      version: 1,
      url: 'https://changebook.example.org/c/hello-name/v/1',
      warnings: [{ severity: 'warning', code: 'no-diagram', message: 'x' }],
    },
  ],
  [
    'version',
    versionAnswerSchema,
    {
      bundle: JSON.parse(text(example, 'bundle.json')) as unknown,
      index: JSON.parse(JSON.stringify(indexBundle(example).index)) as unknown,
      meta: {
        publishedAt: AT,
        sha256: 'f'.repeat(64),
        size: 1234,
        publisher: agent,
        warnings: [],
      },
    },
  ],
  [
    'version of a plan',
    versionAnswerSchema,
    {
      bundle: JSON.parse(text(plan, 'bundle.json')) as unknown,
      index: JSON.parse(JSON.stringify(indexBundle(plan).index)) as unknown,
      meta: {
        publishedAt: AT,
        sha256: 'f'.repeat(64),
        size: 1234,
        publisher: agent,
        warnings: [],
      },
    },
  ],
  [
    'file diff',
    fileDiffAnswerSchema,
    {
      path: 'src/greet.ts',
      diff: JSON.parse(
        JSON.stringify(indexBundle(example).parts('src/greet.ts')?.diff),
      ) as unknown,
    },
  ],
  ['status', statusBodySchema, { status: 'merged' }],
  [
    'comment body',
    createCommentBodySchema,
    {
      version: 1,
      target: 'patch:src/greet.ts#L1-L2',
      quote: { exact: 'greet', prefix: '', suffix: '' },
      body: 'Why?',
      draft: true,
    },
  ],
  [
    'comment body with a choice and no note',
    createCommentBodySchema,
    {
      version: 1,
      target: 'openspec:design#open-questions~1',
      choice: { option: 'no-warn-only' },
    },
  ],
  [
    'comment body with a choice and a note',
    createCommentBodySchema,
    {
      version: 1,
      target: 'openspec:design#open-questions~1',
      choice: { option: 'no-warn-only' },
      body: 'Warnings are enough.',
    },
  ],
  ['edit of the body', editCommentBodySchema, { body: 'Better words.' }],
  ['edit of the choice', editCommentBodySchema, { choice: { option: 'yes' } }],
  ['threads', threadListSchema, { threads: [thread] }],
  [
    'a decision thread',
    threadListSchema,
    {
      threads: [
        {
          ...thread,
          anchor: {
            version: 1,
            target: 'openspec:design#open-questions~1',
            snapshot: 'Should publish refuse a bundle without a walkthrough?',
            options: [
              { id: 'yes-refuse-it', label: 'Yes, refuse it' },
              { id: 'no-warn-only', label: 'No, warn only', recommended: true },
            ],
          },
          body: '',
          choice: { option: 'no-warn-only', label: 'No, warn only' },
        },
      ],
    },
  ],
  ['resolve', resolveBodySchema, { reply: 'Settled.' }],
  [
    'review body',
    createReviewBodySchema,
    { version: 1, verdict: 'approve', body: 'Good.' },
  ],
  ['reviews', reviewListSchema, { reviews: [review] }],
  ['reviews query', reviewsQuerySchema, { after: '1', wait: '120' }],
  [
    'event',
    apiEventSchema,
    { type: 'version-published', id: 'hello-name', version: 3 },
  ],
];

describe('the API contract', () => {
  it('names the refusals of decisions', () => {
    expect(API_ERROR_CODES).toEqual(
      expect.arrayContaining([
        'no-options',
        'unknown-option',
        'choice-from-agent',
        'decision-exists',
      ]),
    );
  });

  it.each(EXAMPLES)(
    'accepts the example of %s and refuses an unknown field',
    (_, schema, value) => {
      expect(schema.safeParse(value).success).toBe(true);
      expect(schema.safeParse({ ...value, surplus: true }).success).toBe(false);
    },
  );

  it('reads the limits of a server that predates context files with the default', () => {
    const { contextFiles: _, ...older } = LIMITS;
    const meta = metaAnswerSchema.parse({
      serverVersion: '0.2.0',
      apiVersion: 1,
      formats: [1],
      limits: older,
    });
    expect(meta.limits.contextFiles).toBe(LIMITS.contextFiles);
  });

  it('reads the index version of a server, and a server that predates it without one', () => {
    const meta = {
      serverVersion: '0.5.0',
      apiVersion: 1,
      formats: [1, 2],
      limits: LIMITS,
    };
    expect(metaAnswerSchema.parse(meta).indexVersion).toBeUndefined();
    expect(
      metaAnswerSchema.parse({ ...meta, indexVersion: INDEX_VERSION })
        .indexVersion,
    ).toBe(INDEX_VERSION);
    expect(
      metaAnswerSchema.safeParse({ ...meta, indexVersion: 0 }).success,
    ).toBe(false);
  });

  it.each([
    ['a wait over 120 seconds', reviewsQuerySchema, { wait: '121' }],
    [
      'a comment body over 20 000 characters',
      createCommentBodySchema,
      { version: 1, target: 'bundle', body: 'x'.repeat(20_001) },
    ],
    [
      'a comment without a body and without a choice',
      createCommentBodySchema,
      { version: 1, target: 'bundle' },
    ],
    [
      'a choice without an option',
      createCommentBodySchema,
      { version: 1, target: 'bundle', choice: {} },
    ],
    ['an edit that changes nothing', editCommentBodySchema, {}],
    [
      'a thread whose choice has no label',
      threadListSchema,
      { threads: [{ ...thread, choice: { option: 'yes' } }] },
    ],
    [
      'setting the status approved by hand',
      statusBodySchema,
      { status: 'approved' },
    ],
    [
      'an unknown phase',
      bundleListSchema,
      { bundles: [{ ...summary, phase: 'review' }] },
    ],
    [
      'an index of another indexer',
      versionAnswerSchema,
      { bundle: {}, index: { indexVersion: 99, targets: [] }, meta: {} },
    ],
    [
      'a full index of version 3',
      versionAnswerSchema,
      {
        bundle: JSON.parse(text(example, 'bundle.json')) as unknown,
        index: { indexVersion: 3, patch: [], contents: {}, targets: [] },
        meta: {
          publishedAt: AT,
          sha256: 'f'.repeat(64),
          size: 1234,
          publisher: agent,
          warnings: [],
        },
      },
    ],
    ['a file diff without its diff', fileDiffAnswerSchema, { path: 'a.ts' }],
  ])('refuses %s', (_, schema, value) => {
    expect(schema.safeParse(value).success).toBe(false);
  });
});
