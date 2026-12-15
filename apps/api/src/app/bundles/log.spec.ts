import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { appendLogEntry, parseLog, readLog, type LogEntry } from './log.js';

const entry: LogEntry = {
  id: 'e_1',
  at: '2026-12-14T10:00:00.000Z',
  author: { name: 'claude@box', kind: 'agent' },
  type: 'status',
  status: 'merged',
};

describe('the bundle log', () => {
  let dir = '';
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'changebook-log-'));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('leaves out a line cut short by a crash, and the next append starts on its own line', async () => {
    const path = join(dir, 'log.jsonl');
    await appendLogEntry(path, entry);
    const text = await readFile(path, 'utf8');
    await writeFile(path, `${text}{"id":"e_2","at":"2026-12`);
    await appendLogEntry(path, { ...entry, id: 'e_3', status: 'closed' });

    const log = await readLog(path);
    expect(log.entries.map((e) => e.id)).toEqual(['e_1', 'e_3']);
    expect(log.problems).toEqual([{ line: 2, message: 'not JSON' }]);
  });

  it('leaves out an entry of an unknown type and keeps the rest', () => {
    const log = parseLog(
      [
        JSON.stringify({ ...entry, type: 'from-the-future' }),
        JSON.stringify(entry),
      ].join('\n'),
    );
    expect(log.entries).toEqual([entry]);
    expect(log.problems).toHaveLength(1);
  });

  it('refuses to write an entry outside the schema', async () => {
    await expect(
      appendLogEntry(join(dir, 'log.jsonl'), {
        ...entry,
        status: 'approved-ish',
      } as unknown as LogEntry),
    ).rejects.toThrow();
  });

  it('reads a comment line written before decisions existed, and lines with a choice', () => {
    const old = {
      id: 'e_1',
      at: '2026-12-14T10:00:00.000Z',
      author: { name: 'Owner', kind: 'person' },
      type: 'comment',
      comment: 'c_abcdef1234',
      anchor: { version: 1, target: 'bundle', snapshot: 'Hello' },
      body: 'Why?',
      draft: false,
    };
    const picked = {
      ...old,
      id: 'e_2',
      comment: 'c_abcdef5678',
      anchor: {
        version: 1,
        target: 'openspec:design#open-questions~1',
        snapshot: 'Should it?',
        options: [
          { id: 'yes', label: 'Yes' },
          { id: 'no', label: 'No', recommended: true },
        ],
      },
      body: '',
      draft: true,
      session: 's_1',
      choice: { option: 'no', label: 'No' },
    };
    const edits = [
      { ...base, id: 'e_3', body: 'A note' },
      { ...base, id: 'e_4', choice: { option: 'yes', label: 'Yes' } },
    ];
    const log = parseLog(
      [old, picked, ...edits].map((line) => JSON.stringify(line)).join('\n'),
    );
    expect(log.problems).toEqual([]);
    expect(log.entries).toEqual([old, picked, ...edits]);
  });

  it('leaves out an edit that changes nothing', () => {
    const log = parseLog(JSON.stringify(base));
    expect(log.entries).toEqual([]);
    expect(log.problems).toHaveLength(1);
  });
});

const base = {
  id: 'e_9',
  at: '2026-12-14T10:00:00.000Z',
  author: { name: 'Owner', kind: 'person' },
  type: 'comment-edited',
  comment: 'c_abcdef5678',
};
