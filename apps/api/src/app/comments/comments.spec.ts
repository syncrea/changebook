import { COMMENT_ID } from '@changebook/format';
import {
  apiPaths,
  reviewListSchema,
  reviewSchema,
  threadListSchema,
  threadSchema,
  type Thread,
} from '@changebook/format/contract';

import {
  cookieOf,
  exampleVersion,
  ownerHeaders,
  TEST_AGENT,
  TEST_PASSPHRASE,
  testApp,
  type TestApp,
} from '../../test-app.spec-support.js';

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
});
