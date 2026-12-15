import {
  apiEventSchema,
  apiPaths,
  type ApiEvent,
} from '@changebook/format/contract';

import {
  exampleVersion,
  testApp,
  type TestApp,
} from '../../test-app.spec-support.js';
import { STREAMS_PER_ADDRESS } from './sse.js';

const COMMENTS = apiPaths.comments('hello-name');
const backend = testApp();

/** An open event stream: the events read so far, and whether it ended. */
const openStream = async (base: string, headers: Record<string, string>) => {
  const controller = new AbortController();
  const answer = await fetch(`${base}/api/events`, {
    headers,
    signal: controller.signal,
  });
  const events: ApiEvent[] = [];
  let text = '';
  let ended = false;
  const reading = (async () => {
    const reader = answer.body?.getReader();
    const decoder = new TextDecoder();
    for (;;) {
      const chunk = await reader
        ?.read()
        .catch(() => ({ done: true, value: undefined }));
      if (chunk === undefined || chunk.done) break;
      text += decoder.decode(chunk.value, { stream: true });
      for (
        let end = text.indexOf('\n\n');
        end !== -1;
        end = text.indexOf('\n\n')
      ) {
        const frame = text.slice(0, end);
        text = text.slice(end + 2);
        const type = /^event: (.+)$/m.exec(frame)?.[1];
        const data = /^data: (.+)$/m.exec(frame)?.[1];
        if (type !== undefined && data !== undefined)
          events.push(
            apiEventSchema.parse({ type, ...(JSON.parse(data) as object) }),
          );
      }
    }
    ended = true;
  })();
  return {
    answer,
    events,
    ended: () => ended,
    close: async () => {
      controller.abort();
      await reading;
    },
  };
};

const until = async (check: () => boolean): Promise<void> => {
  for (let i = 0; i < 100 && !check(); i++)
    await new Promise((r) => setTimeout(r, 20));
  expect(check()).toBe(true);
};

describe('the event stream', () => {
  let test: TestApp;
  let base: string;
  let owner: Record<string, string>;
  beforeEach(async () => {
    test = await backend.start();
    await test.app.listen(0, '127.0.0.1');
    base = await test.app.getUrl();
    owner = { cookie: test.credentials.owner['cookie'] ?? '' };
  });

  it('streams new bundles and versions, published threads, reviews and status changes by id, but no drafts', async () => {
    const stream = await openStream(base, owner);
    expect(stream.answer.headers.get('content-type')).toContain(
      'text/event-stream',
    );
    await test.publish(exampleVersion(1));
    await test.request('POST', COMMENTS, {
      as: 'owner',
      body: { version: 1, target: 'bundle', body: 'A draft' },
    });
    const agent = await test.request('POST', COMMENTS, {
      body: { version: 1, target: 'bundle', body: 'Published' },
    });
    const threadId = (agent.body as { id: string }).id;
    await test.request('POST', apiPaths.reviews('hello-name'), {
      as: 'owner',
      body: { version: 1, verdict: 'request-changes' },
    });
    await until(() => stream.events.length >= 6);
    const draftId = (
      (await test.request('GET', COMMENTS, { as: 'owner' })).body as {
        threads: { id: string }[];
      }
    ).threads.find((t) => t.id !== threadId)?.id;
    expect(stream.events).toEqual([
      { type: 'bundle-created', id: 'hello-name' },
      { type: 'version-published', id: 'hello-name', version: 1 },
      { type: 'thread-changed', id: 'hello-name', threadId },
      { type: 'thread-changed', id: 'hello-name', threadId: draftId },
      { type: 'status-changed', id: 'hello-name', status: 'changes-requested' },
      { type: 'review-submitted', id: 'hello-name', round: 1 },
    ]);
    await stream.close();
  });

  it('ends the stream of a revoked token at its next event', async () => {
    const stream = await openStream(base, test.credentials.agent);
    expect(stream.answer.status).toBe(200);
    expect((await test.request('DELETE', apiPaths.session)).status).toBe(204);
    await test.publish(exampleVersion(1), { as: 'owner' });
    await until(stream.ended);
    expect(stream.events).toEqual([]);
  });

  it(`refuses more than ${STREAMS_PER_ADDRESS} open streams per address`, async () => {
    const streams = await Promise.all(
      Array.from({ length: STREAMS_PER_ADDRESS }, () =>
        openStream(base, owner),
      ),
    );
    expect(streams.every((s) => s.answer.status === 200)).toBe(true);
    const one = await fetch(`${base}/api/events`, { headers: owner });
    expect(one.status).toBe(429);
    await Promise.all(streams.map((s) => s.close()));
  });
});
