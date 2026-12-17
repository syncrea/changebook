// Starts Claude Code on the local build (`npm run local:claude`, after `nx build cli`): the plugin from `plugin/`
// stands in for an installed `changebook` plugin for this session, so the skill and its CLI are this checkout's, and
// the CLI talks to the server of `npm run local` (its data folder `tmp/local`, its passphrase file).
//
// A `--plugin-dir` plugin replaces a same-named installed one (its skill), but the installed one's `bin/` stays on
// the Bash tool's PATH, ahead of ours, even with it switched off: so `plugin/bin` goes first on PATH.
//
// The variables go in through `--settings` as well as the environment: a user's settings `env` block (say a
// CHANGEBOOK_URL for their own server) outranks the environment Claude Code was started with, but not `--settings`.
// An empty CHANGEBOOK_URL, CHANGEBOOK_TOKEN or CHANGEBOOK_PASSPHRASE counts as unset for the CLI.
// Arguments after `--` go on to `claude` (`npm run local:claude -- --resume`).
import { spawn } from 'node:child_process';
import { delimiter, join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');

const env = {
  PATH: [join(ROOT, 'plugin', 'bin'), process.env.PATH].join(delimiter),
  CHANGEBOOK_DATA: join(ROOT, 'tmp', 'local'),
  CHANGEBOOK_URL: '',
  CHANGEBOOK_TOKEN: '',
  CHANGEBOOK_PASSPHRASE: '',
};

const child = spawn(
  'claude',
  [
    '--plugin-dir',
    join(ROOT, 'plugin'),
    '--settings',
    JSON.stringify({ env }),
    ...process.argv.slice(2),
  ],
  { stdio: 'inherit', env: { ...process.env, ...env } },
);
child.on('error', (error) => {
  console.error(`local:claude: cannot start claude: ${error.message}`);
  process.exit(1);
});
child.on('exit', (code, signal) => {
  if (signal !== null) process.kill(process.pid, signal);
  else process.exit(code ?? 0);
});
