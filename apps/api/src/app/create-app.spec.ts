import { FORMATS, INDEX_VERSION } from '@changebook/format';
import {
  API_VERSION,
  apiErrorSchema,
  metaAnswerSchema,
} from '@changebook/format/contract';

import { serverLimits } from '../lib/env.js';
import { testApp } from '../test-app.spec-support.js';

const backend = testApp();

describe('the server', () => {
  it("answers /api/meta in the contract's shape, with its own lowered limits", async () => {
    const { request } = await backend.start({
      config: { limits: serverLimits(1) },
    });
    const answer = await request('GET', '/api/meta');
    expect(answer.status).toBe(200);
    const meta = metaAnswerSchema.parse(answer.body);
    expect(meta).toMatchObject({
      apiVersion: API_VERSION,
      formats: [...FORMATS],
      indexVersion: INDEX_VERSION,
    });
    expect(meta.formats).toEqual([1, 2]);
    expect(meta.limits.archiveBytes).toBe(1024 * 1024);
  });

  it.each([
    ['an unknown route', 'GET', '/api/nothing', undefined, 404],
    ['a body that is not JSON', 'PATCH', '/api/bundles/x', 'not json', 400],
  ])('answers %s in the error shape', async (_, method, url, body, status) => {
    const { request } = await backend.start();
    const answer = await request(method, url, {
      ...(body === undefined ? {} : { body: Buffer.from(body) }),
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
    });
    expect(answer.status).toBe(status);
    expect(apiErrorSchema.safeParse(answer.body).success).toBe(true);
  });
});
