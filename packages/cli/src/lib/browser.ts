import { spawn } from 'node:child_process';
import { accessSync, constants, readFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';

/** How long an opener may take before it counts as started (a browser that stays in the foreground). */
const OPENER_WAIT_MS = 5000;

/** Linux under WSL: whether `wslview` (wslu) is on the PATH. */
export interface Wsl {
  readonly wslview: boolean;
}

/**
 * The system's program that opens a URL in the default browser, with its arguments. Under WSL (`wsl` given) it is
 * `wslview` when there is one, else Windows' own opener through interop.
 */
export const openerOf = (
  platform: NodeJS.Platform,
  url: string,
  wsl?: Wsl,
): readonly [string, readonly string[]] => {
  if (platform === 'darwin') return ['open', [url]];
  // Not `cmd /c start`: cmd would read `&` in the URL as the end of the command.
  if (platform === 'win32')
    return ['rundll32', ['url.dll,FileProtocolHandler', url]];
  if (wsl !== undefined)
    return wsl.wslview
      ? ['wslview', [url]]
      : ['rundll32.exe', ['url.dll,FileProtocolHandler', url]];
  return ['xdg-open', [url]];
};

/** Whether this Linux is WSL: `WSL_DISTRO_NAME` is set, or the kernel's version names Microsoft. */
export const isWsl = (
  env: Readonly<Record<string, string | undefined>>,
  procVersion: string | undefined,
): boolean =>
  (env['WSL_DISTRO_NAME'] ?? '') !== '' || /microsoft/i.test(procVersion ?? '');

/** Whether a program is an executable file in one of the PATH's folders. */
const onPath = (
  program: string,
  env: Readonly<Record<string, string | undefined>>,
): boolean =>
  (env['PATH'] ?? '')
    .split(delimiter)
    .filter((dir) => dir !== '')
    .some((dir) => {
      try {
        accessSync(join(dir, program), constants.X_OK);
        return true;
      } catch {
        return false;
      }
    });

const procVersion = (): string | undefined => {
  try {
    return readFileSync('/proc/version', 'utf8');
  } catch {
    return undefined;
  }
};

/** WSL's openers on this machine, or undefined when it is no WSL. */
const wslHere = (
  platform: NodeJS.Platform,
  env: Readonly<Record<string, string | undefined>>,
): Wsl | undefined =>
  platform === 'linux' && isWsl(env, procVersion())
    ? { wslview: onPath('wslview', env) }
    : undefined;

/**
 * Opens a URL in the default browser (`xdg-open`, `open`, `url.dll`; under WSL `wslview` or Windows' `url.dll`):
 * true when the opener started and did not fail within a few seconds, false when there is none or it failed (then
 * the caller prints the link).
 */
export const openWithSystem = (
  url: string,
  platform: NodeJS.Platform = process.platform,
): Promise<boolean> =>
  new Promise((resolve) => {
    const [program, args] = openerOf(
      platform,
      url,
      wslHere(platform, process.env),
    );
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
