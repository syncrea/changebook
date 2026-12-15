import { spawn } from 'node:child_process';

/** How long an opener may take before it counts as started (a browser that stays in the foreground). */
const OPENER_WAIT_MS = 5000;

/** The system's program that opens a URL in the default browser, with its arguments. */
export const openerOf = (
  platform: NodeJS.Platform,
  url: string,
): readonly [string, readonly string[]] => {
  if (platform === 'darwin') return ['open', [url]];
  // Not `cmd /c start`: cmd would read `&` in the URL as the end of the command.
  if (platform === 'win32')
    return ['rundll32', ['url.dll,FileProtocolHandler', url]];
  return ['xdg-open', [url]];
};

/**
 * Opens a URL in the default browser (`xdg-open`, `open`, `url.dll`): true when the opener started and did not
 * fail within a few seconds, false when there is none or it failed (then the caller prints the link).
 */
export const openWithSystem = (
  url: string,
  platform: NodeJS.Platform = process.platform,
): Promise<boolean> =>
  new Promise((resolve) => {
    const [program, args] = openerOf(platform, url);
    const child = spawn(program, [...args], {
      stdio: 'ignore',
      detached: true,
    });
    const timer = setTimeout(() => {
      child.unref();
      resolve(true);
    }, OPENER_WAIT_MS);
    child.once('error', () => {
      clearTimeout(timer);
      resolve(false);
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      resolve(code === 0);
    });
  });
