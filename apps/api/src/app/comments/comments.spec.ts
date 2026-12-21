import { appendFile, writeFile } from 'node:fs/promises';

import { COMMENT_ID } from '@changebook/format';
import {
  apiPaths,
  reviewListSchema,
  reviewSchema,
  threadListSchema,
  threadSchema,
  type Thread,
} from '@changebook/format/contract';
import { buildBundle } from '@changebook/format/testing';

import {
  cookieOf,
  exampleVersion,
  ownerHeaders,
  TEST_AGENT,
  TEST_PASSPHRASE,
  testApp,
  type TestApp,
} from '../../test-app.spec-support.js';
import { dataLayout } from '../bundles/layout.js';

const ID = 'hello-name';
const COMMENTS = apiPaths.comments(ID);
const REVIEWS = apiPaths.reviews(ID);
const NODE = 'walk:then-the-command-line-passes-it-on/1/main';

const backend = testApp();

const started = async (): Promise<TestApp> => {
  const app = await backend.start();
  expect((await app.publish(exampleVersion(1))).status).toBe(201);
  return app;
};

describe('comments and reviews', () => {
  const draft = async (app: TestApp, body: string, target = NODE) => {
    const answer = await app.request('POST', COMMENTS, {
      as: 'owner',
      body: { version: 1, target, body },
    });
    expect(answer.status).toBe(201);
    return threadSchema.parse(answer.body);
  };
  const listed = async (
    app: TestApp,
    query = '',
    as: 'owner' | 'agent' = 'agent',
  ) =>
    threadListSchema.parse(
      (await app.request('GET', `${COMMENTS}${query}`, { as })).body,
    ).threads;
  const status = async (app: TestApp) =>
    (await app.request('GET', apiPaths.bundle(ID))).body.status as string;

  it('anchors a comment on a diagram node with the snapshot the server takes, signed Owner', async () => {
    const app = await started();
    const thread = await draft(app, 'Why does main read it?');
    expect(thread.id).toMatch(COMMENT_ID);
    expect(thread.anchor).toEqual({
      version: 1,
      target: NODE,
      snapshot: 'main reads --name',
    });
    expect(thread.author).toEqual({ name: 'Owner', kind: 'person' });
    expect(thread).toMatchObject({
      draft: true,
      state: 'open',
      placement: { version: 1, result: 'same' },
    });
  });

  it.each([
    [
      'a quote that is not in the target',
      { target: NODE, quote: { exact: 'nowhere', prefix: '', suffix: '' } },
      'quote-not-found',
    ],
    [
      'a target the version does not have',
      { target: 'walk:no-such-step' },
      'unresolved-reference',
    ],
  ])('refuses %s with 422', async (_, fields, code) => {
    const app = await started();
    const answer = await app.request('POST', COMMENTS, {
      as: 'owner',
      body: { version: 1, body: 'x', ...fields },
    });
    expect(answer.status).toBe(422);
    expect(answer.body.code).toBe(code);
  });

  it('keeps drafts private to their session: other sessions and agents neither see nor change them', async () => {
    const app = await started();
    const mine = await draft(app, 'Private thought');
    expect(await listed(app)).toEqual([]);
    const login = await app.request('POST', apiPaths.session, {
      as: 'none',
      body: { passphrase: TEST_PASSPHRASE },
    });
    const other = ownerHeaders(cookieOf(login));
    expect(
      (await app.request('GET', COMMENTS, { as: 'none', headers: other })).body,
    ).toEqual({
      threads: [],
    });
    for (const method of ['PATCH', 'DELETE'])
      expect(
        (
          await app.request(method, apiPaths.comment(ID, mine.id), {
            as: 'none',
            headers: other,
            body: { body: 'hijacked' },
          })
        ).status,
      ).toBe(404);
    expect(
      (
        await app.request('POST', apiPaths.replies(ID, mine.id), {
          body: { body: 'peek' },
        })
      ).status,
    ).toBe(404);
    const edited = await app.request('PATCH', apiPaths.comment(ID, mine.id), {
      as: 'owner',
      body: { body: 'Better thought' },
    });
    expect(threadSchema.parse(edited.body).body).toBe('Better thought');
    expect(
      (
        await app.request('DELETE', apiPaths.comment(ID, mine.id), {
          as: 'owner',
        })
      ).status,
    ).toBe(204);
    expect(await listed(app, '', 'owner')).toEqual([]);
  });

  it('sends three drafts as review 1 with request-changes: agents see them, the status moves', async () => {
    const app = await started();
    const ids = [
      (await draft(app, 'One')).id,
      (await draft(app, 'Two')).id,
      (await draft(app, 'Three', 'bundle')).id,
    ];
    const sent = await app.request('POST', REVIEWS, {
      as: 'owner',
      body: { version: 1, verdict: 'request-changes', body: 'Please look.' },
    });
    expect(sent.status).toBe(201);
    expect(reviewSchema.parse(sent.body)).toMatchObject({
      round: 1,
      threads: ids,
      verdict: 'request-changes',
    });
    expect((await listed(app)).map((t) => [t.id, t.draft, t.review])).toEqual(
      ids.map((id) => [id, false, 1]),
    );
    expect(await status(app)).toBe('changes-requested');
    expect(app.events.slice(-5)).toEqual([
      ...ids.map((threadId) => ({ type: 'thread-changed', id: ID, threadId })),
      { type: 'status-changed', id: ID, status: 'changes-requested' },
      { type: 'review-submitted', id: ID, round: 1 },
    ]);
    const late = await app.request(
      'PATCH',
      apiPaths.comment(ID, ids[0] ?? ''),
      {
        as: 'owner',
        body: { body: 'too late' },
      },
    );
    expect(late.status).toBe(409);
  });

  it('lets only the owner send a review', async () => {
    const app = await started();
    const answer = await app.request('POST', REVIEWS, {
      body: { version: 1, verdict: 'approve' },
    });
    expect(answer.status).toBe(403);
    expect(await status(app)).toBe('in-review');
  });

  it('publishes an agent’s comment at once under its name; a version answers it; the owner reopens it', async () => {
    const app = await started();
    const created = await app.request('POST', COMMENTS, {
      body: {
        version: 1,
        target: 'bundle',
        body: 'Shall I split it?',
        draft: true,
      },
    });
    const thread: Thread = threadSchema.parse(created.body);
    expect(thread).toMatchObject({
      draft: false,
      author: { name: TEST_AGENT, kind: 'agent' },
    });
    const v2 = await app.publish(
      exampleVersion(2, (j) => ({
        ...j,
        addresses: [{ comment: thread.id, reply: 'Done …' }],
      })),
    );
    expect(v2.status).toBe(201);
    const [resolved] = await listed(app, '?version=2');
    expect(resolved).toMatchObject({ state: 'resolved', resolvedIn: 2 });
    expect(resolved?.replies).toEqual([
      expect.objectContaining({
        body: 'Done …',
        kind: 'resolved',
        version: 2,
        author: { name: TEST_AGENT, kind: 'agent' },
      }),
    ]);
    const reopened = threadSchema.parse(
      (
        await app.request('POST', apiPaths.reopen(ID, thread.id), {
          as: 'owner',
          body: { reply: 'Not yet.' },
        })
      ).body,
    );
    expect(reopened.state).toBe('open');
    expect(reopened.resolvedIn).toBeUndefined();
    expect(reopened.replies.map((r) => [r.kind, r.body])).toEqual([
      ['resolved', 'Done …'],
      ['reopened', 'Not yet.'],
    ]);
    expect(
      (await app.request('POST', apiPaths.reopen(ID, thread.id), { body: {} }))
        .status,
    ).toBe(409);
    const again = await app.request('POST', apiPaths.resolve(ID, thread.id), {
      body: {},
    });
    expect(threadSchema.parse(again.body).state).toBe('resolved');
  });

  it('lists a thread only for its version and later ones, placed into the version asked for', async () => {
    const app = await started();
    await app.publish(exampleVersion(2));
    await app.request('POST', COMMENTS, {
      body: { version: 2, target: 'bundle', body: 'On v2' },
    });
    await app.request('POST', COMMENTS, {
      body: { version: 1, target: NODE, body: 'On v1' },
    });
    expect((await listed(app, '?version=1')).map((t) => t.body)).toEqual([
      'On v1',
    ]);
    expect(
      (await listed(app, '?version=2')).map((t) => [
        t.body,
        t.placement.version,
      ]),
    ).toEqual([
      ['On v2', 2],
      ['On v1', 2],
    ]);
    expect((await app.request('GET', `${COMMENTS}?version=3`)).status).toBe(
      404,
    );
  });

  it('answers a waiting agent as soon as the next review is sent, and 204 when the wait ends', async () => {
    const app = await started();
    expect((await app.request('GET', `${REVIEWS}?after=0&wait=1`)).status).toBe(
      204,
    );
    const waiting = app.request('GET', `${REVIEWS}?after=0&wait=60`);
    await new Promise((resolve) => setTimeout(resolve, 100));
    const sentAt = Date.now();
    await app.request('POST', REVIEWS, {
      as: 'owner',
      body: { version: 1, verdict: 'approve' },
    });
    const answer = await waiting;
    expect(Date.now() - sentAt).toBeLessThan(2000);
    expect(answer.status).toBe(200);
    expect(
      reviewListSchema.parse(answer.body).reviews.map((r) => r.round),
    ).toEqual([1]);
    const now = await app.request('GET', `${REVIEWS}?after=0&wait=60`);
    expect(now.body).toMatchObject({
      reviews: [{ round: 1, verdict: 'approve' }],
    });
    expect((await app.request('GET', `${REVIEWS}?wait=121`)).status).toBe(400);
  });

  describe('decisions', () => {
    const QUESTION = 'openspec:design#open-questions~1';
    const YES = 'yes-fall-back';
    const NO = 'no-greet-the-empty-name';
    const pick = (
      app: TestApp,
      option: string,
      fields: Record<string, unknown> = {},
      as: 'owner' | 'agent' = 'owner',
      headers?: Record<string, string>,
    ) =>
      app.request('POST', COMMENTS, {
        as: headers === undefined ? as : 'none',
        ...(headers === undefined ? {} : { headers }),
        body: { version: 1, target: QUESTION, choice: { option }, ...fields },
      });
    const edit = (app: TestApp, id: string, body: unknown) =>
      app.request('PATCH', apiPaths.comment(ID, id), { as: 'owner', body });

    it('makes a draft whose anchor holds the options and whose choice has the words, both from the index', async () => {
      const app = await started();
      const answer = await pick(app, NO, {
        options: [{ id: 'forged', label: 'Forged' }],
      });
      expect(answer.status).toBe(400);
      const thread = threadSchema.parse((await pick(app, NO)).body);
      expect(thread).toMatchObject({
        draft: true,
        body: '',
        choice: { option: NO, label: 'No, greet the empty name' },
        anchor: {
          version: 1,
          target: QUESTION,
          options: [
            { id: YES, label: 'Yes, fall back' },
            { id: NO, label: 'No, greet the empty name' },
          ],
        },
      });
      expect(thread.anchor.snapshot).toContain('fall back to the world');
    });

    it('keeps the options out of an ordinary comment on the same item', async () => {
      const app = await started();
      const thread = await draft(app, 'Why ask?', QUESTION);
      expect(thread.anchor).not.toHaveProperty('options');
      expect(thread).not.toHaveProperty('choice');
    });

    it.each([
      [
        'an option the target does not have',
        QUESTION,
        'maybe',
        'unknown-option',
      ],
      ['a target without options', NODE, YES, 'no-options'],
    ])('refuses %s with 422', async (_, target, option, code) => {
      const app = await started();
      const answer = await pick(app, option, { target });
      expect(answer.status).toBe(422);
      expect(answer.body.code).toBe(code);
      if (code === 'unknown-option')
        expect(answer.body.details).toEqual({ options: [YES, NO] });
    });

    it('refuses a choice from an agent', async () => {
      const app = await started();
      const answer = await pick(app, YES, {}, 'agent');
      expect(answer.status).toBe(422);
      expect(answer.body.code).toBe('choice-from-agent');
      expect(await listed(app)).toEqual([]);
    });

    it('changes a draft pick and its note, refuses a second pick, and fixes the pick once it is sent', async () => {
      const app = await started();
      const first = threadSchema.parse((await pick(app, YES)).body);
      const second = await pick(app, NO, { body: 'Or rather this.' });
      expect(second.status).toBe(409);
      expect(second.body).toMatchObject({
        code: 'decision-exists',
        details: { thread: first.id },
      });
      const changed = threadSchema.parse(
        (await edit(app, first.id, { choice: { option: NO } })).body,
      );
      expect(changed).toMatchObject({
        id: first.id,
        body: '',
        choice: { option: NO, label: 'No, greet the empty name' },
      });
      const noted = threadSchema.parse(
        (await edit(app, first.id, { body: 'Empty is a name too.' })).body,
      );
      expect(noted).toMatchObject({
        body: 'Empty is a name too.',
        choice: { option: NO },
      });
      expect((await edit(app, first.id, {})).status).toBe(400);
      const wrong = await edit(app, first.id, { choice: { option: 'maybe' } });
      expect(wrong.body.code).toBe('unknown-option');
      const plain = await draft(app, 'A plain one');
      expect(
        (await edit(app, plain.id, { choice: { option: YES } })).body.code,
      ).toBe('no-options');

      await app.request('POST', REVIEWS, {
        as: 'owner',
        body: { version: 1, verdict: 'request-changes' },
      });
      const late = await edit(app, first.id, { choice: { option: YES } });
      expect(late.status).toBe(409);
      expect(late.body.code).toBe('not-a-draft');

      const login = await app.request('POST', apiPaths.session, {
        as: 'none',
        body: { passphrase: TEST_PASSPHRASE },
      });
      const other = ownerHeaders(cookieOf(login));
      const blocked = await pick(app, YES, {}, 'owner', other);
      expect(blocked.status).toBe(409);
      expect(blocked.body.details).toEqual({ thread: first.id });

      await app.request('POST', apiPaths.resolve(ID, first.id), {
        body: { reply: 'Asking again with a third answer later.' },
      });
      const again = await pick(app, YES, {}, 'owner', other);
      expect(again.status).toBe(201);
      expect(threadSchema.parse(again.body).choice?.option).toBe(YES);
    });

    it('places a pick from v1 into v2 as changed: the question was answered and its options are gone', async () => {
      const app = await started();
      const thread = threadSchema.parse((await pick(app, YES)).body);
      expect(
        (await app.publish(exampleVersion(2, undefined, 'hello-bundle-v2')))
          .status,
      ).toBe(201);
      const [placed] = (await listed(app, '?version=2', 'owner')).filter(
        (t) => t.id === thread.id,
      );
      expect(placed?.placement).toEqual({
        version: 2,
        result: 'changed',
        target: QUESTION,
      });
      expect(placed?.choice?.option).toBe(YES);
    });
  });

  /** Version `n` of a bundle that only tells a story. */
  const story = (n: number, walkthrough: string) =>
    buildBundle({
      id: ID,
      version: n,
      files: { 'src/a.ts': { before: 'a\n', after: `b${n}\n` } },
      walkthrough,
      json: n === 1 ? {} : { versionNote: `Version ${n}.` },
    });
  const publishAll = async (app: TestApp, stories: readonly string[]) => {
    for (const [i, walkthrough] of stories.entries()) {
      const answer = await app.publish(story(i + 1, walkthrough));
      expect(answer.status, JSON.stringify(answer.body)).toBe(201);
    }
  };
  /** Per version, where each thread sits, by its body. */
  const placements = async (app: TestApp, versions: readonly number[]) =>
    Promise.all(
      versions.map(async (version) =>
        Object.fromEntries(
          (await listed(app, `?version=${version}`)).map((t) => [
            t.body,
            [t.placement.result, t.placement.target],
          ]),
        ),
      ),
    );

  describe('table rows and the parts of diagrams', () => {
    const V1 = `# Login

## Login

What the server refuses:

| Case              | Answer |
| ----------------- | ------ |
| Unknown passkey   | 404    |
| Old challenge     | 410    |
| Counter went down | 409    |

\`\`\`mermaid
sequenceDiagram
  participant P as login page
  participant api as API
  P->>api: name
  api-->>P: 404
  api-->>P: challenge
  P->>api: signature
  Note over P,api: only once
\`\`\`

\`\`\`mermaid
erDiagram
  CUSTOMER ||--o{ "Delivery Address" : has
\`\`\`
`;
    // A row and a message above the commented ones, and a paragraph above the ER diagram.
    const V2 = V1.replace(
      '| Unknown passkey ',
      '| No name | 400 |\n| Unknown passkey ',
    )
      .replace('  P->>api: name', '  P->>P: read the name\n  P->>api: name')
      .replace(
        '```mermaid\nerDiagram',
        'What it keeps:\n\n```mermaid\nerDiagram',
      );
    // Another answer in the commented row, another id for the page, and the paragraph gone again.
    const V3 = V2.replace('| 409 ', '| 403 ')
      .replaceAll(/\bP\b/g, 'Page')
      .replace('What it keeps:\n\n', '');

    it('stores the snapshot of each and places it over three versions, also from indexes of version 4', async () => {
      const app = await backend.start();
      await publishAll(app, [V1, V2, V3]);
      const comment = async (body: string, target: string) => {
        const answer = await app.request('POST', COMMENTS, {
          body: { version: 1, target, body },
        });
        expect(answer.status, JSON.stringify(answer.body)).toBe(201);
        return threadSchema.parse(answer.body).anchor;
      };
      const targets = {
        row: 'walk:login/2~r3',
        message: 'walk:login/3~m4',
        note: 'walk:login/3~n1',
        participant: 'walk:login/3/P',
        entity: 'walk:login/4/Delivery%20Address',
      };
      const anchors = [];
      for (const [body, target] of Object.entries(targets))
        anchors.push(await comment(body, target));
      expect(anchors).toEqual([
        {
          version: 1,
          target: targets.row,
          snapshot: 'Counter went down\t409',
        },
        {
          version: 1,
          target: targets.message,
          snapshot: 'login page → API: signature',
        },
        { version: 1, target: targets.note, snapshot: 'only once' },
        { version: 1, target: targets.participant, snapshot: 'login page' },
        { version: 1, target: targets.entity, snapshot: 'Delivery Address' },
      ]);

      const expected = [
        {
          row: ['moved', 'walk:login/2~r4'],
          message: ['moved', 'walk:login/3~m5'],
          note: ['same', targets.note],
          participant: ['same', targets.participant],
          entity: ['moved', 'walk:login/5/Delivery%20Address'],
        },
        {
          row: ['changed', 'walk:login/2~r4'],
          message: ['moved', 'walk:login/3~m5'],
          note: ['same', targets.note],
          participant: ['moved', 'walk:login/3/Page'],
          entity: ['same', targets.entity],
        },
      ];
      expect(await placements(app, [2, 3])).toEqual(expected);

      // Stored indexes of version 4: the server rebuilds them before it places anything.
      const layout = dataLayout(app.dataDir);
      for (const n of [1, 2, 3])
        await writeFile(
          layout.index(ID, n),
          JSON.stringify({ indexVersion: 4, files: [], targets: [] }),
        );
      const again = await app.restart();
      expect(await placements(again, [2, 3])).toEqual(expected);
    });

    it('refuses a row and a message that are not there with 422', async () => {
      const app = await backend.start();
      await publishAll(app, [V1]);
      for (const [target, reason] of [
        ['walk:login/2~r9', /has 3 rows/],
        ['walk:login/3~m9', /has 4 messages/],
        ['walk:login/2~m1', /not a sequence diagram/],
      ] as const) {
        const answer = await app.request('POST', COMMENTS, {
          body: { version: 1, target, body: 'x' },
        });
        expect(answer.status).toBe(422);
        expect(answer.body.code).toBe('unresolved-reference');
        expect(JSON.stringify(answer.body)).toMatch(reason);
      }
    });
  });

  describe('a log written before rows and the parts of diagrams were places', () => {
    const V1 = `# Guard

## Guard

- checks the key
- reads the clock
- answers the caller

\`\`\`mermaid
flowchart LR
  api[The API] --> store[The store]
  api --> gone[Old cache]
\`\`\`

\`\`\`mermaid
classDiagram
  Guard --> Clock
\`\`\`

| Case | Answer |
| ---- | ------ |
| gone | 410    |

\`\`\`mermaid
sequenceDiagram
  P->>api: name
\`\`\`
`;
    // An item above, a reworded one, a paragraph above the diagrams, a box with other words and one that is gone.
    const V2 = V1.replace('- checks the key', '- is new\n- checks the key')
      .replace('- reads the clock', '- reads the clock twice')
      .replace('```mermaid\nflowchart', 'As drawn:\n\n```mermaid\nflowchart')
      .replace('[The store]', '[The disk]')
      .replace('  api --> gone[Old cache]\n', '');
    const V3 = V2.replace('- is new\n', '').replace('As drawn:\n\n', '');
    /** The lines as version 0.7.0 wrote them: each comment's target and snapshot. */
    const COMMENTED: readonly (readonly [string, string, string])[] = [
      ['item', 'walk:guard/1~1', 'checks the key'],
      ['reworded item', 'walk:guard/1~2', 'reads the clock'],
      ['box', 'walk:guard/2/api', 'The API'],
      ['reworded box', 'walk:guard/2/store', 'The store'],
      ['deleted box', 'walk:guard/2/gone', 'Old cache'],
      ['class', 'walk:guard/3/Clock', 'Clock'],
      ['whole table', 'walk:guard/4', 'Case\tAnswer\ngone\t410'],
      ['whole diagram', 'walk:guard/5', 'sequenceDiagram\n  P->>api: name'],
    ];

    it('gives every comment the place it had', async () => {
      const app = await backend.start();
      await publishAll(app, [V1, V2, V3]);
      const layout = dataLayout(app.dataDir);
      await appendFile(
        layout.log(ID),
        COMMENTED.map(
          ([body, target, snapshot], i) =>
            `${JSON.stringify({
              id: `e_old${i}`,
              at: '2026-12-14T10:00:00.000Z',
              author: { name: 'Owner', kind: 'person' },
              type: 'comment',
              comment: `c_abcdefgh${i + 2}`,
              anchor: { version: 1, target, snapshot },
              body,
              draft: false,
            })}\n`,
        ).join(''),
      );
      const again = await app.restart();
      // The same answers as the server of version 0.7.0 gives for these bundles and this log.
      expect(await placements(again, [1, 2, 3])).toEqual([
        Object.fromEntries(
          COMMENTED.map(([body, target]) => [body, ['same', target]]),
        ),
        {
          item: ['moved', 'walk:guard/1~2'],
          'reworded item': ['changed', 'walk:guard/1~3'],
          box: ['moved', 'walk:guard/3/api'],
          'reworded box': ['changed', 'walk:guard/3/store'],
          'deleted box': ['outdated', undefined],
          class: ['moved', 'walk:guard/4/Clock'],
          'whole table': ['moved', 'walk:guard/5'],
          'whole diagram': ['moved', 'walk:guard/6'],
        },
        {
          item: ['same', 'walk:guard/1~1'],
          'reworded item': ['changed', 'walk:guard/1~2'],
          box: ['same', 'walk:guard/2/api'],
          'reworded box': ['changed', 'walk:guard/2/store'],
          'deleted box': ['outdated', undefined],
          class: ['same', 'walk:guard/3/Clock'],
          'whole table': ['same', 'walk:guard/4'],
          'whole diagram': ['same', 'walk:guard/5'],
        },
      ]);
    });
  });
});
