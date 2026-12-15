import type { IncomingHttpHeaders } from 'node:http';

/** The session cookie's name over plain HTTP (development on a LAN without a certificate). */
export const SESSION_COOKIE = 'changebook_session';
/**
 * Its name over HTTPS: the `__Host-` prefix makes the browser keep it Secure, on `/` and for this host only, so no
 * other site or subdomain can set or shadow it.
 */
export const SECURE_SESSION_COOKIE = '__Host-changebook_session';

/** What the helpers read of a request: its headers and its socket. */
export interface RequestLike {
  readonly headers: IncomingHttpHeaders;
  readonly raw: {
    readonly socket: {
      readonly remoteAddress?: string;
      readonly encrypted?: boolean;
    };
  };
}

const lastValue = (
  header: string | string[] | undefined,
): string | undefined => {
  const joined = Array.isArray(header) ? header.join(',') : header;
  const last = joined?.split(',').at(-1)?.trim();
  return last === undefined || last === '' ? undefined : last;
};

/**
 * The client's address: the socket's peer, or behind the proxy (`CHANGEBOOK_TRUST_PROXY`) the last hop of
 * `X-Forwarded-For`, the one the proxy itself added (earlier hops are the client's to forge).
 */
export const clientAddress = (
  request: RequestLike,
  trustProxy: boolean,
): string =>
  (trustProxy ? lastValue(request.headers['x-forwarded-for']) : undefined) ??
  request.raw.socket.remoteAddress ??
  'unknown';

/** True when the browser came over HTTPS: directly, or as the trusted proxy reports it. */
export const cameOverHttps = (
  request: RequestLike,
  trustProxy: boolean,
): boolean =>
  trustProxy
    ? lastValue(request.headers['x-forwarded-proto']) === 'https'
    : request.raw.socket.encrypted === true;

/** The cookie's name for a request over HTTPS or not. */
export const sessionCookieName = (https: boolean): string =>
  https ? SECURE_SESSION_COOKIE : SESSION_COOKIE;

/** One cookie of a `Cookie` header; undefined when it is not there or empty. */
export const readCookie = (
  header: string | undefined,
  name: string,
): string | undefined => {
  for (const part of header?.split(';') ?? []) {
    const index = part.indexOf('=');
    if (index !== -1 && part.slice(0, index).trim() === name) {
      const value = part.slice(index + 1).trim();
      return value === '' ? undefined : value;
    }
  }
  return undefined;
};

/** The `Set-Cookie` value of a session: HttpOnly, SameSite=Strict, and over HTTPS Secure with the `__Host-` name. */
export const sessionCookie = (secret: string, https: boolean): string =>
  [
    `${sessionCookieName(https)}=${secret}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    ...(https ? ['Secure'] : []),
  ].join('; ');

/** The `Set-Cookie` value that removes the session cookie. */
export const clearedSessionCookie = (https: boolean): string =>
  `${sessionCookie('', https)}; Max-Age=0`;

/** The bearer token of an `Authorization` header; `null` when the header is there but not a bearer token. */
export const bearerToken = (
  header: string | undefined,
): string | null | undefined => {
  if (header === undefined) return undefined;
  const match = /^Bearer +(\S+) *$/i.exec(header);
  return match?.[1] ?? null;
};

/** True when an `Origin` names the host the request was sent to; a missing or odd one never matches. */
export const originMatches = (
  origin: string | undefined,
  host: string | undefined,
): boolean => {
  if (origin === undefined || host === undefined || host === '') return false;
  try {
    const from = new URL(origin);
    if (from.protocol !== 'http:' && from.protocol !== 'https:') return false;
    return from.host === new URL(`${from.protocol}//${host}`).host;
  } catch {
    return false;
  }
};

/** The header and value a cookie request other than GET or HEAD carries (add-api D5). */
const CSRF_HEADER = 'x-changebook';

/**
 * The CSRF rule of cookie requests: a method other than GET or HEAD needs `X-Changebook: 1` and an `Origin`
 * equal to the server's own. Bearer requests are not judged here (a page cannot send that header cross-site).
 */
export const csrfAllowed = (
  method: string,
  headers: IncomingHttpHeaders,
): boolean =>
  method === 'GET' ||
  method === 'HEAD' ||
  (headers[CSRF_HEADER] === '1' && originMatches(headers.origin, headers.host));
