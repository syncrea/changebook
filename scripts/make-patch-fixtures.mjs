// Makes the patch parser's fixture (packages/format/fixtures/patch) from a throwaway git repository:
// real `git diff` output with every case the parser reads, and the files on both sides. Run once and commit:
// node scripts/make-patch-fixtures.mjs
import { rmSync } from 'node:fs';
import { join } from 'node:path';

import { DIFF_ARGS, repository, writeOut } from './git-fixture.mjs';

const OUT = join(import.meta.dirname, '../packages/format/fixtures/patch');
const lines = (n, word) =>
  Array.from({ length: n }, (_, i) => `${word} ${i + 1}`).join('\n') + '\n';
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');

const repo = repository();
try {
  repo.write('src/modified.ts', lines(30, 'line'));
  repo.write('src/deleted.ts', lines(3, 'gone'));
  repo.write('src/login.ts', lines(20, 'login'));
  repo.write('src/source.ts', lines(20, 'copy me'));
  repo.write('späce.ts', 'eins\nzwei\n');
  repo.write('crlf.txt', 'one\r\ntwo\r\nthree\r\n');
  repo.write('no-newline.txt', 'a\nb\nc\n');
  repo.write('script.sh', 'echo hi\n', 0o644);
  repo.write('logo.png', PNG);
  const base = repo.commit('base');

  repo.write(
    'src/modified.ts',
    lines(30, 'line')
      .replace('line 2\n', 'line two\nline 2b\n')
      .replace('line 25\n', ''),
  );
  repo.remove('src/deleted.ts');
  repo.write('src/added.ts', lines(2, 'new'));
  repo.remove('src/login.ts');
  repo.write(
    'src/old-login.ts',
    lines(20, 'login').replace('login 10\n', 'login ten\n'),
  );
  repo.write(
    'src/copied.ts',
    lines(20, 'copy me').replace('copy me 20\n', 'copied 20\n'),
  );
  repo.write('späce.ts', 'eins\nzwei\ndrei\n');
  repo.write('crlf.txt', 'one\r\n2\r\nthree\r\n');
  repo.write('no-newline.txt', 'a\nb\nc');
  repo.write('script.sh', 'echo hi\n', 0o755);
  repo.write('logo.png', Buffer.concat([PNG, Buffer.from([0, 1, 2])]));
  const head = repo.commit('change');

  rmSync(OUT, { recursive: true, force: true });
  writeOut(join(OUT, 'changes.patch'), repo.git(...DIFF_ARGS, base, head));
  const names = repo
    .git('diff', '--name-status', '-z', '--find-renames', base, head)
    .toString()
    .split('\0')
    .filter(Boolean);
  for (let i = 0; i < names.length; ) {
    const status = names[i] ?? '';
    const isPair = status.startsWith('R') || status.startsWith('C');
    const oldPath = names[i + 1];
    const newPath = isPair ? names[i + 2] : oldPath;
    i += isPair ? 3 : 2;
    if (!status.startsWith('A'))
      writeOut(join(OUT, 'before', oldPath), repo.show(base, oldPath));
    if (!status.startsWith('D'))
      writeOut(join(OUT, 'after', newPath), repo.show(head, newPath));
  }
} finally {
  repo.done();
}
