import { createHash } from 'node:crypto';

import { bytesOf } from './files.js';
import { sha256Hex } from './hash.js';

describe('sha256Hex', () => {
  it.each([
    ['empty', new Uint8Array()],
    ['abc', bytesOf('abc')],
    ['55 bytes (padding fits one block)', new Uint8Array(55).fill(97)],
    ['56 bytes (padding needs a second block)', new Uint8Array(56).fill(97)],
    ['64 bytes', new Uint8Array(64).fill(1)],
    ['UTF-8 text', bytesOf('Grüße, 世界\n'.repeat(500))],
    ['all byte values', Uint8Array.from({ length: 1000 }, (_, i) => i % 256)],
  ])('agrees with node:crypto on %s', (_, bytes) => {
    expect(sha256Hex(bytes)).toBe(
      createHash('sha256').update(bytes).digest('hex'),
    );
  });
});
