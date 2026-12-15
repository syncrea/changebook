import { runCli } from './program.js';

// A reader that stops early (`changebook refs | head`) closes stdout: stop quietly, as other commands do.
process.stdout.on('error', (error: NodeJS.ErrnoException) => {
  if (error.code !== 'EPIPE') throw error;
  process.exit(process.exitCode ?? 0);
});

/** The `changebook` command (add-cli): runs with the process's folder, environment and streams. */
const code = await runCli(process.argv.slice(2), {
  cwd: process.cwd(),
  env: process.env,
  out: (text) => process.stdout.write(`${text}\n`),
  err: (text) => process.stderr.write(`${text}\n`),
  stdin: process.stdin,
  stderr: process.stderr,
  stdoutIsTTY: process.stdout.isTTY === true,
});
process.exitCode = code;
