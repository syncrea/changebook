import { getHeapStatistics } from 'node:v8';

import { apiPaths, threadSchema } from '@changebook/format/contract';
import { largeBundle, largeBundlePath } from '@changebook/format/testing';

import { testApp } from '../test-app.spec-support.js';

const backend = testApp();
const ID = 'a-large-change';
const MIB = 1024 * 1024;
const FILES = 2000;
const LINES = 40;

/** The file whose lines move down by one line in every version after the first. */
const MOVING = largeBundlePath(1234);
/** The file that changes under its thread in version 3. */
const EDITED = largeBundlePath(42);

const version = (n: number) =>
  largeBundle({
    files: FILES,
    lines: LINES,
    version: n,
    change: 'modified',
    edit: (path, content) =>
      path === MOVING
        ? `// v${n}\n`.repeat(n - 1) + content
        : path === EDITED && n >= 3
          ? content.replace('compute(1,', 'computeOther(1,')
          : content,
  });

/**
 * "Threads on a long change" (lean-version-index, api-bundles): a change of 2 000 touched files, threads made in
 * version 1, four more versions, and the threads listed, in a worker with the image's heap of 384 MB
 * (`vitest.config.mts`). Running out of heap would end the worker and fail the spec.
 */
describe('a large change within the heap', () => {
  it('publishes 5 versions of 2 000 files and places the threads of version 1 into the last', async () => {
    const limit = getHeapStatistics().heap_size_limit;
    // The worker runs with --max-old-space-size=384: the whole limit (old and young space) stays near it.
    expect(limit).toBeLessThan(450 * MIB);
    let peak = 0;
    const sample = (): void => {
      peak = Math.max(peak, process.memoryUsage().heapUsed);
    };
    const sampler = setInterval(sample, 5);

    const app = await backend.start();
    expect((await app.publish(version(1))).status).toBe(201);
    sample();
    const targets = [
      `code:${MOVING}#L12-L13`,
      `patch:${MOVING}#L20`,
      `patch:${EDITED}`,
      `code:${largeBundlePath(1999)}#L1`,
      'walk:the-first-and-the-last',
    ];
    for (const target of targets) {
      const made = await app.request('POST', apiPaths.comments(ID), {
        body: { version: 1, target, body: `On ${target}` },
      });
      expect(made.status).toBe(201);
    }
    for (let n = 2; n <= 5; n++) {
      expect((await app.publish(version(n))).status).toBe(201);
      sample();
    }

    const listed = await app.request('GET', apiPaths.comments(ID), {
      as: 'owner',
    });
    sample();
    clearInterval(sampler);
    expect(listed.status).toBe(200);
    const threads = (listed.body.threads as unknown[]).map((t) =>
      threadSchema.parse(t),
    );
    const placed = Object.fromEntries(
      threads.map((t) => [t.anchor.target, t.placement]),
    );
    expect(placed).toEqual({
      [`code:${MOVING}#L12-L13`]: {
        version: 5,
        result: 'moved',
        target: `code:${MOVING}#L16-L17`,
      },
      [`patch:${MOVING}#L20`]: {
        version: 5,
        result: 'moved',
        target: `patch:${MOVING}#L24`,
      },
      [`patch:${EDITED}`]: {
        version: 5,
        result: 'changed',
        target: `patch:${EDITED}`,
      },
      [`code:${largeBundlePath(1999)}#L1`]: {
        version: 5,
        result: 'same',
        target: `code:${largeBundlePath(1999)}#L1`,
      },
      'walk:the-first-and-the-last': {
        version: 5,
        result: 'same',
        target: 'walk:the-first-and-the-last',
      },
    });
    console.info(
      `large change: heap limit ${Math.round(limit / MIB)} MiB, peak used ${Math.round(peak / MIB)} MiB`,
    );
    expect(peak).toBeLessThan(384 * MIB);
  });
});
