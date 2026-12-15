import {
  apiPaths,
  loginCodeSchema,
  webPath,
} from '@changebook/format/contract';

import { openWithSystem } from '../lib/browser.js';
import { createClient } from '../lib/client.js';
import { EXIT, fail, type Context } from '../lib/context.js';
import { resolveServer } from '../lib/credentials.js';

/** Options of `changebook open`. */
export interface OpenOptions {
  /** The change to open; the list without one. */
  readonly bundle?: string;
  readonly server?: string;
  /** Print the page's URL instead of opening the browser (no login code is asked for). */
  readonly print?: boolean;
}

/** The login page's link that exchanges a one-time code and goes on to a page of the web. */
export const loginLink = (
  server: string,
  code: string,
  page: string,
): string => {
  const query = new URLSearchParams({ code });
  if (page !== '/') query.set('next', page);
  return `${server}/login?${query.toString()}`;
};

/**
 * `changebook open [<bundle>]` (add-agent-portability D3): asks the server for a one-time login code with the
 * CLI's token and opens the web with it in the default browser, logged in, on the change or the list; prints the
 * link when no browser can be opened. `--print` only prints the page's URL.
 */
export const openWeb = async (
  ctx: Context,
  options: OpenOptions,
): Promise<void> => {
  const page = options.bundle === undefined ? '/' : webPath(options.bundle);
  if (options.print === true) {
    ctx.out(`${await resolveServer(ctx, options.server)}${page}`);
    return;
  }
  const client = await createClient(ctx, options.server);
  const answer = await client.call('POST', apiPaths.loginCodes, {
    schema: loginCodeSchema,
  });
  if (answer.data === undefined)
    return fail(EXIT.refused, `${client.server} gave no login code`);
  const link = loginLink(client.server, answer.data.code, page);
  if (await (ctx.openBrowser ?? openWithSystem)(link)) {
    ctx.out(`opened ${client.server}${page} in the browser`);
    return;
  }
  ctx.err(
    'no browser could be opened; this link logs in once, within a minute:',
  );
  ctx.out(link);
};
