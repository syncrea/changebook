import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';

import { receiveUpload } from './publish.js';

describe('receiving an upload', () => {
  it('stops a body without a length as soon as it passes the limit, and keeps nothing', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'changebook-upload-'));
    let sent = 0;
    const endless = Readable.from(
      (function* () {
        for (;;) {
          sent += 1024;
          yield Buffer.alloc(1024);
        }
      })(),
    );
    try {
      const upload = await receiveUpload(endless, dir, 10 * 1024);
      expect(upload.ok === false && upload.error).toMatchObject({
        status: 413,
        code: 'too-large',
      });
      expect(sent).toBeLessThan(64 * 1024);
      expect(await readdir(dir)).toEqual([]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
