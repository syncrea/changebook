import { createHash } from 'node:crypto';
import { mkdtemp, rm, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

import { filesFromTexts } from '../files.js';
import { LIMITS } from '../limits.js';
import { loadExample } from '../testing/examples.js';
import { packBundle, readArchive } from './archive.js';
import { readBundleFolder, writeBundleFolder } from './folder.js';

/** One raw ustar entry, written by hand so specs can make what `packBundle` never would. */
const entry = (
  name: string,
  type: string,
  content = '',
  { prefix = '', link = '' } = {},
): Buffer => {
  const header = Buffer.alloc(512);
  header.write(name, 0, 100);
  header.write('0000644\0', 100);
  header.write('0000000\0', 108);
  header.write('0000000\0', 116);
  header.write(
    `${Buffer.byteLength(content).toString(8).padStart(11, '0')}\0`,
    124,
  );
  header.write('00000000000\0', 136);
  header.fill(0x20, 148, 156);
  header.write(type, 156);
  header.write(link, 157, 100);
  header.write('ustar\0', 257);
  header.write('00', 263);
  header.write(prefix, 345, 155);
  const sum = header.reduce((total, byte) => total + byte, 0);
  header.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148);
  const body = Buffer.from(content);
  return Buffer.concat([
    header,
    body,
    Buffer.alloc((512 - (body.length % 512)) % 512),
  ]);
};
const archive = (...entries: Buffer[]): Uint8Array =>
  gzipSync(Buffer.concat([...entries, Buffer.alloc(1024)]));

const example = loadExample('hello-bundle');
const sha256 = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex');
const packed = (): Uint8Array => {
  const result = packBundle(example);
  if (!result.ok) throw new Error(result.error);
  return result.value;
};

describe('packBundle and readArchive', () => {
  it('round-trips the example, also when streamed in small chunks', async () => {
    const bytes = packed();
    expect(await readArchive(bytes)).toEqual({
      ok: true,
      value: new Map([...example].sort(([a], [b]) => (a < b ? -1 : 1))),
    });
    const chunks = async function* (): AsyncGenerator<Uint8Array> {
      for (let at = 0; at < bytes.length; at += 100)
        yield bytes.subarray(at, at + 100);
    };
    const streamed = await readArchive(chunks());
    expect(streamed.ok && streamed.value.size).toBe(example.size);
  });

  it("packs the same bundle to the same bytes, whatever the files' times", async () => {
    const dir = await mkdtemp(join(tmpdir(), 'changebook-archive-'));
    try {
      expect((await writeBundleFolder(dir, example)).ok).toBe(true);
      const first = packBundle(await readBundleFolder(dir));
      for (const path of example.keys())
        await utimes(
          join(dir, path),
          new Date(2030, 1, 1),
          new Date(2030, 1, 1),
        );
      const second = packBundle(await readBundleFolder(dir));
      expect(first.ok && second.ok && sha256(first.value)).toBe(
        second.ok && sha256(second.value),
      );
      expect(first.ok && sha256(first.value)).toBe(sha256(packed()));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('writes long paths through the ustar prefix and reads them back', async () => {
    const path = `files/after/${'deep/'.repeat(30)}file.ts`;
    const bytes = packBundle(filesFromTexts({ [path]: 'x' }));
    expect(bytes.ok && (await readArchive(bytes.value))).toMatchObject({
      ok: true,
      value: new Map([[path, new TextEncoder().encode('x')]]),
    });
  });

  it('refuses to pack a path an archive cannot hold or that is unsafe', () => {
    expect(
      packBundle(filesFromTexts({ [`files/after/${'x'.repeat(300)}`]: 'x' }))
        .ok,
    ).toBe(false);
    expect(packBundle(filesFromTexts({ '../x': 'x' })).ok).toBe(false);
  });

  it.each([
    [
      'a symbolic link',
      archive(entry('files/after/x', '2', '', { link: '/etc/passwd' })),
      'archive-entry-type',
    ],
    [
      'a hard link',
      archive(entry('files/after/x', '1', '', { link: 'bundle.json' })),
      'archive-entry-type',
    ],
    ['a device', archive(entry('dev', '3')), 'archive-entry-type'],
    [
      'a pax header',
      archive(entry('pax', 'x', 'path=../../etc')),
      'archive-entry-type',
    ],
    [
      'a path with ..',
      archive(entry('files/../../etc/passwd', '0', 'x')),
      'archive-path',
    ],
    [
      'an absolute path',
      archive(entry('/etc/passwd', '0', 'x')),
      'archive-path',
    ],
    ['a backslash', archive(entry('files\\..\\x', '0', 'x')), 'archive-path'],
    [
      'a duplicate',
      archive(entry('bundle.json', '0', 'a'), entry('bundle.json', '0', 'b')),
      'archive-duplicate',
    ],
    [
      'a truncated archive',
      gzipSync(entry('bundle.json', '0', 'x'.repeat(2000)).subarray(0, 700)),
      'archive-truncated',
    ],
    [
      'something that is not gzip',
      new TextEncoder().encode('hello'),
      'archive-corrupt',
    ],
    [
      'a broken header',
      archive(Buffer.concat([Buffer.from('x'), entry('a', '0').subarray(1)])),
      'archive-corrupt',
    ],
  ])('refuses %s', async (_, bytes, code) => {
    expect(await readArchive(bytes)).toMatchObject({
      ok: false,
      error: { code },
    });
  });

  it('refuses too many entries', async () => {
    const bytes = archive(entry('a', '0'), entry('b', '0'), entry('c', '0'));
    expect(await readArchive(bytes, { ...LIMITS, entries: 2 })).toMatchObject({
      ok: false,
      error: { code: 'too-many-entries', limit: 2 },
    });
  });

  it('stops a gzip bomb at the unpacked limit and names it', async () => {
    const bomb = gzipSync(
      Buffer.concat([
        entry('files/after/zeros', '0', ''),
        Buffer.alloc(200 * 1024 * 1024),
      ]),
    );
    expect(bomb.length).toBeLessThan(1024 * 1024);
    expect(await readArchive(bomb)).toMatchObject({
      ok: false,
      error: { code: 'too-large', limit: LIMITS.unpackedBytes },
    });
  });

  it('stops at the compressed limit', async () => {
    expect(
      await readArchive(packed(), { ...LIMITS, archiveBytes: 100 }),
    ).toMatchObject({ ok: false, error: { code: 'too-large', limit: 100 } });
  });

  it('refuses to write a bundle with an unsafe path into a folder', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'changebook-archive-'));
    try {
      expect(
        await writeBundleFolder(
          dir,
          filesFromTexts({ 'a.txt': 'x', '../escape.txt': 'x' }),
        ),
      ).toMatchObject({ ok: false });
      expect((await readBundleFolder(dir)).size).toBe(0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
