import {
  filesFromTexts,
  indexBundle,
  placeAnchor,
  snapshotOf,
  versionSource,
  type BundleFiles,
  type BundleJson,
  type FileParts,
  type VersionIndex,
  type VersionSource,
} from '@changebook/format';
import type {
  Author,
  BundleStatus,
  Review,
  Thread,
  VersionMeta,
} from '@changebook/format/contract';

import examples from './example-bundles.json';
import { planTexts, SHOUT_PLAN, type PlanSpec } from './plan-bundles';

/**
 * A version as the mock keeps it: its skeleton index (what the server serves), the parts of its files, its files as
 * published (served raw), `bundle.json` and the server's meta.
 */
export interface MockVersion {
  readonly index: VersionIndex;
  readonly parts: FileParts;
  readonly files: BundleFiles;
  readonly bundle: BundleJson;
  readonly meta: VersionMeta;
}

/** A change as the mock keeps it. */
export interface MockChange {
  readonly id: string;
  status: BundleStatus;
  updatedAt: string;
  readonly versions: MockVersion[];
  readonly threads: Thread[];
  readonly reviews: Review[];
  approvedVersion?: number;
}

type ExampleName = keyof typeof examples;

export const OWNER: Author = { name: 'Owner', kind: 'person' };
export const AGENT: Author = { name: 'claude@buildbox', kind: 'agent' };

const ZERO_SHA = '0'.repeat(64);

/** A version from the texts of a bundle. */
const versionFromTexts = (
  texts: Readonly<Record<string, string>>,
  publishedAt: string,
): MockVersion => {
  const files = filesFromTexts(texts);
  const { index, parts } = indexBundle(files);
  if (index.bundle === undefined)
    throw new Error('the mock bundle has no valid bundle.json');
  return {
    index,
    parts,
    files,
    bundle: index.bundle,
    meta: {
      publishedAt,
      sha256: ZERO_SHA,
      size: Object.values(texts).reduce((sum, text) => sum + text.length, 0),
      publisher: AGENT,
      warnings: [],
    },
  };
};

/** A version from an example bundle, its `bundle.json` changed by `patch` (another id, title, repo). */
export const versionOf = (
  name: ExampleName,
  patch: Partial<BundleJson> = {},
  publishedAt = '2026-12-14T10:01:00Z',
  files: Readonly<Record<string, string>> = {},
): MockVersion => {
  const texts: Record<string, string> = { ...examples[name], ...files };
  const json = JSON.parse(texts['bundle.json'] ?? '{}') as BundleJson;
  texts['bundle.json'] = JSON.stringify({ ...json, ...patch });
  return versionFromTexts(texts, publishedAt);
};

/** A version's skeleton with its parts: what placing, snapshots and compare take. */
export const sourceOf = (version: MockVersion): VersionSource =>
  versionSource(version);

/** Version 1 of a plan (format 2, `phase: plan`, add-plan-phase): see {@link planTexts}. */
export const planVersionOf = (spec: PlanSpec): MockVersion =>
  versionFromTexts(planTexts(spec), spec.createdAt);

/** The path of the `i`-th file (from 0) of {@link largeVersionOf}. */
export const largePath = (i: number): string =>
  `src/module-${String(i).padStart(4, '0')}.ts`;

/** Lines of each file of {@link largeVersionOf}; its tenth changes. */
const LARGE_LINES = 20;

/**
 * Version 1 of a large change made in memory (lean-version-index): `count` modified files of 20 lines whose tenth
 * line changes, so each diff has one hunk with hidden lines before and after it. For specs of the Changes tab with
 * more files than start open. `walkthrough` replaces its one-line story.
 */
export const largeVersionOf = (
  count: number,
  id = 'a-large-change',
  walkthrough?: string,
): MockVersion => {
  const texts: Record<string, string> = {};
  const patch: string[] = [];
  const entries: BundleJson['files'][number][] = [];
  const hex = (n: number, digit: string): string =>
    `${String(n).padStart(8, '0')}${digit.repeat(32)}`;
  for (let i = 0; i < count; i++) {
    const path = largePath(i);
    const line = (n: number, changed = false): string =>
      `export const value${n}${changed ? 'Changed' : ''} = ${n * i};`;
    const lines = Array.from({ length: LARGE_LINES }, (_, j) => j + 1);
    texts[`files/before/${path}`] = `${lines.map((n) => line(n)).join('\n')}\n`;
    texts[`files/after/${path}`] =
      `${lines.map((n) => line(n, n === 10)).join('\n')}\n`;
    patch.push(
      `diff --git a/${path} b/${path}`,
      `index ${hex(i, 'a')}..${hex(i, 'b')} 100644`,
      `--- a/${path}`,
      `+++ b/${path}`,
      '@@ -7,7 +7,7 @@',
      ...[7, 8, 9].map((n) => ` ${line(n)}`),
      `-${line(10)}`,
      `+${line(10, true)}`,
      ...[11, 12, 13].map((n) => ` ${line(n)}`),
    );
    entries.push({
      path,
      change: 'modified',
      additions: 1,
      deletions: 1,
      binary: false,
      before: true,
      after: true,
    });
  }
  texts['changes.patch'] = `${patch.join('\n')}\n`;
  texts['walkthrough.md'] =
    walkthrough ??
    `# A large change\n\nIt touches ${count} files, the first is [this one](patch:${largePath(0)}).\n`;
  const json = JSON.parse(
    examples['hello-bundle']['bundle.json'],
  ) as BundleJson;
  texts['bundle.json'] = JSON.stringify({
    ...json,
    openspec: undefined,
    id,
    version: 1,
    title: 'A large change',
    files: entries,
  });
  return versionFromTexts(texts, '2026-12-15T10:00:00Z');
};

/** The target of block `n` of the walkthrough's step number `step` (1 = the first `##` step). */
const blockOf = (version: MockVersion, step: number, n: number): string => {
  const slug = version.index.walkthrough?.steps[step]?.slug ?? 'intro';
  return `walk:${slug}/${n}`;
};

/** A thread anchored in `version`, placed into `shown` the way the server places it. */
export const placeThread = (
  thread: Thread,
  versions: readonly MockVersion[],
  shown: number,
): Thread => {
  const from = versions.find((v) => v.bundle.version === thread.anchor.version);
  const to = versions.find((v) => v.bundle.version === shown);
  if (from === undefined || to === undefined || from === to)
    return {
      ...thread,
      placement: {
        version: shown,
        result: 'same',
        target: thread.anchor.target,
      },
    };
  const placement = placeAnchor(thread.anchor, sourceOf(from), sourceOf(to));
  return {
    ...thread,
    placement: {
      version: shown,
      result: placement.result,
      ...(placement.target === undefined ? {} : { target: placement.target }),
    },
  };
};

const threadOn = (
  version: MockVersion,
  id: string,
  target: string,
  body: string,
  extra: Partial<Thread> = {},
): Thread => {
  const snapshot = snapshotOf(sourceOf(version), target);
  return {
    id,
    anchor: {
      version: version.bundle.version,
      target,
      snapshot: snapshot.ok ? snapshot.value : '',
    },
    author: OWNER,
    body,
    createdAt: version.meta.publishedAt,
    draft: false,
    state: 'open',
    replies: [],
    placement: { version: version.bundle.version, result: 'same', target },
    ...extra,
  };
};

/**
 * Quick decisions beyond the example's one (add-list-items-and-quick-decisions D4): a second open question whose
 * agent recommends an answer (`(*)`), a walkthrough paragraph with options after it, nested list items, and an
 * image (`asset:`).
 */
const DECISIONS: Readonly<Record<string, string>> = {
  'openspec/design.md': `${examples['hello-bundle']['openspec/design.md'].trimEnd()}
- Should \`--name\` take its value after an equals sign too (\`--name=Ada\`)? Most tools accept both, so I recommend it.
  - ( ) Only \`--name Ada\`
  - (*) Both forms
`,
  'walkthrough.md': `${examples['hello-bundle']['walkthrough.md'].trimEnd()}

## Where the name comes from

The command reads the name in this order:

- the \`--name\` flag
  - its next argument
  - nothing when it is the last one
- the world, as before

Should a later version read \`$HELLO_NAME\` as well?

- ( ) Yes, after the flag
- (*) No, keep one source

![How the name reaches the greeting](asset:name-flow.svg)
`,
  // An image of the bundle. The mock's fetch never sees an <img>'s request: the browser asks the dev server's /api.
  'assets/name-flow.svg': `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="240" viewBox="0 0 640 240" font-family="sans-serif" font-size="15">
  <rect width="640" height="240" fill="#fbfaf7"/>
  <g fill="#fff" stroke="#8a8780">
    <rect x="24" y="90" width="150" height="60" rx="8"/>
    <rect x="245" y="90" width="150" height="60" rx="8"/>
    <rect x="466" y="90" width="150" height="60" rx="8"/>
  </g>
  <g stroke="#4a4844" stroke-width="1.5" marker-end="url(#a)">
    <path d="M174 120h66"/><path d="M395 120h66"/>
  </g>
  <defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0l10 5-10 5z" fill="#4a4844"/></marker></defs>
  <g fill="#1f1e1c" text-anchor="middle">
    <text x="99" y="125">--name Ada</text><text x="320" y="125">parseArgs</text><text x="541" y="125">Hello, Ada!</text>
  </g>
</svg>
`,
};

const others: readonly {
  readonly id: string;
  readonly title: string;
  readonly repo: string;
  readonly branch: string;
  readonly status: BundleStatus;
  readonly updatedAt: string;
  /** Files changed from the example's v1. */
  readonly files?: Readonly<Record<string, string>>;
}[] = [
  {
    id: 'rate-limit-per-key',
    title: 'Rate-limit the public API per key',
    repo: 'parcel-api',
    branch: 'cb/rate-limit-per-key',
    status: 'changes-requested',
    updatedAt: '2026-12-13T16:10:00Z',
  },
  {
    id: 'settings-one-form',
    title: 'Fold the settings page into one form',
    repo: 'parcel-web',
    branch: 'cb/settings-one-form',
    status: 'draft',
    updatedAt: '2026-12-14T08:20:00Z',
    files: DECISIONS,
  },
  {
    id: 'retry-webhooks',
    title: 'Retry failed webhooks with backoff',
    repo: 'parcel-api',
    branch: 'cb/retry-webhooks',
    status: 'approved',
    updatedAt: '2026-12-12T11:05:00Z',
  },
  {
    id: 'drop-legacy-export',
    title: 'Drop the legacy CSV export',
    repo: 'parcel-web',
    branch: 'cb/drop-legacy-export',
    status: 'merged',
    updatedAt: '2026-12-09T14:40:00Z',
  },
  {
    id: 'inline-search',
    title: 'Search inside the address book',
    repo: 'hello',
    branch: 'cb/inline-search',
    status: 'closed',
    updatedAt: '2026-12-02T09:00:00Z',
  },
];

/**
 * The plans (add-plan-phase): `greet-shout`, a plan in review with a thread on a line of the unchanged
 * `src/greet.ts`; `name-planned-first`, a plan the owner approved and its build as version 2 (the examples
 * `hello-plan` and `hello-plan-v2`).
 */
const planChanges = (): MockChange[] => {
  const shout = planVersionOf(SHOUT_PLAN);
  const named = {
    id: 'name-planned-first',
    title: 'Greet someone by name, planned first',
    repo: { name: 'hello', branch: 'cb/name-planned-first' },
  };
  const plan = versionOf('hello-plan', named, '2026-12-13T09:00:00Z');
  const built = versionOf('hello-plan-v2', named, '2026-12-13T15:00:00Z');
  return [
    {
      id: SHOUT_PLAN.id,
      status: 'in-review',
      updatedAt: '2026-12-14T11:20:00Z',
      versions: [shout],
      threads: [
        threadOn(
          shout,
          'c_p4ln2s8qwe',
          'code:src/greet.ts#L6',
          'Does `--shout --name Ada` work in either order?',
          { createdAt: '2026-12-14T11:20:00Z' },
        ),
      ],
      reviews: [],
    },
    {
      id: named.id,
      status: 'in-review',
      updatedAt: built.meta.publishedAt,
      versions: [plan, built],
      threads: [],
      reviews: [
        {
          round: 1,
          version: 1,
          verdict: 'approve',
          author: OWNER,
          createdAt: '2026-12-13T10:00:00Z',
          threads: [],
        },
      ],
      approvedVersion: 1,
    },
  ];
};

/**
 * The mock's changes: `hello-name` in two versions with threads (the examples), two plans, and one per other
 * status.
 */
export const seedChanges = (): MockChange[] => {
  const v1 = versionOf('hello-bundle', {}, '2026-12-14T10:01:00Z');
  const v2 = versionOf('hello-bundle-v2', {}, '2026-12-14T10:02:00Z');
  const answered = threadOn(
    v1,
    'c_7k2qm4xd9a',
    blockOf(v1, 1, 1),
    'Should an empty name fall back to the world too?',
    {
      state: 'resolved',
      resolvedIn: 2,
      review: 1,
      replies: [
        {
          id: 'r_1',
          author: AGENT,
          body: 'Done: an empty name falls back too ([the fallback](patch:src/greet.ts#L2)).',
          createdAt: v2.meta.publishedAt,
          kind: 'resolved',
          version: 2,
        },
      ],
    },
  );
  const open = threadOn(
    v2,
    'c_m3wq8z2kpd',
    'patch:src/greet.ts#L4-L8',
    'What does `hello --name` print with nothing after it?',
    { createdAt: '2026-12-14T10:30:00Z' },
  );
  const hello: MockChange = {
    id: 'hello-name',
    status: 'in-review',
    updatedAt: '2026-12-14T10:30:00Z',
    versions: [v1, v2],
    threads: [answered, open],
    reviews: [
      {
        round: 1,
        version: 1,
        verdict: 'request-changes',
        author: OWNER,
        createdAt: '2026-12-14T10:01:30Z',
        threads: ['c_7k2qm4xd9a'],
      },
    ],
  };
  return [
    hello,
    ...planChanges(),
    ...others.map((other) => ({
      id: other.id,
      status: other.status,
      updatedAt: other.updatedAt,
      versions: [
        versionOf(
          'hello-bundle',
          {
            id: other.id,
            title: other.title,
            repo: { name: other.repo, branch: other.branch },
          },
          other.updatedAt,
          other.files,
        ),
      ],
      threads: [],
      reviews: [],
      ...(other.status === 'approved' || other.status === 'merged'
        ? { approvedVersion: 1 }
        : {}),
    })),
  ];
};
