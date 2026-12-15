import {
  bearerToken,
  clientAddress,
  csrfAllowed,
  cameOverHttps,
} from './http.js';

const request = (headers: Record<string, string>, encrypted = false) => ({
  headers,
  raw: { socket: { remoteAddress: '172.18.0.2', encrypted } },
});

describe('reading a request', () => {
  it('takes the address and scheme from the proxy only when trusted, and then only its last hop', () => {
    const forwarded = request({
      'x-forwarded-for': '6.6.6.6, 192.168.1.20',
      'x-forwarded-proto': 'http, https',
    });
    expect(clientAddress(forwarded, true)).toBe('192.168.1.20');
    expect(cameOverHttps(forwarded, true)).toBe(true);
    expect(clientAddress(forwarded, false)).toBe('172.18.0.2');
    expect(cameOverHttps(forwarded, false)).toBe(false);
    expect(
      cameOverHttps(request({ 'x-forwarded-proto': 'https, http' }), true),
    ).toBe(false);
  });

  it('tells a missing Authorization header from one that is not a bearer token', () => {
    expect(bearerToken(undefined)).toBeUndefined();
    expect(bearerToken('Basic dXNlcjpwYXNz')).toBeNull();
    expect(bearerToken('Bearer cbt_abc')).toBe('cbt_abc');
  });
});

describe('the CSRF rule of cookie requests', () => {
  const host = 'changebook.lan';
  it.each([
    ['GET without anything', 'GET', {}, true],
    [
      'POST with the header and its own origin',
      'POST',
      { 'x-changebook': '1', origin: `https://${host}` },
      true,
    ],
    ['POST without the header', 'POST', { origin: `https://${host}` }, false],
    [
      'POST with the header but another origin',
      'POST',
      { 'x-changebook': '1', origin: 'https://evil.example' },
      false,
    ],
    [
      'DELETE with the header but no origin',
      'DELETE',
      { 'x-changebook': '1' },
      false,
    ],
    [
      'PATCH with a null origin',
      'PATCH',
      { 'x-changebook': '1', origin: 'null' },
      false,
    ],
  ] as const)('%s', (_, method, headers, allowed) => {
    expect(csrfAllowed(method, { host, ...headers })).toBe(allowed);
  });
});
