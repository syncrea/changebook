/** The paths of the API (add-api D3), so the CLI and the web build them one way. Ids are URL-encoded. */
const e = encodeURIComponent;

export const apiPaths = {
  health: '/api/health',
  session: '/api/session',
  loginCodes: '/api/login-codes',
  tokens: '/api/tokens',
  token: (tokenId: string): string => `/api/tokens/${e(tokenId)}`,
  meta: '/api/meta',
  events: '/api/events',
  bundles: '/api/bundles',
  bundle: (id: string): string => `/api/bundles/${e(id)}`,
  versions: (id: string): string => `/api/bundles/${e(id)}/versions`,
  version: (id: string, n: number): string =>
    `/api/bundles/${e(id)}/versions/${n}`,
  versionFile: (id: string, n: number, path: string): string =>
    `/api/bundles/${e(id)}/versions/${n}/files/${path.split('/').map(e).join('/')}`,
  /** One touched file's diff (lean-version-index D3). */
  versionDiff: (id: string, n: number, path: string): string =>
    `/api/bundles/${e(id)}/versions/${n}/diff/${path.split('/').map(e).join('/')}`,
  archive: (id: string, n: number): string =>
    `/api/bundles/${e(id)}/versions/${n}/archive`,
  compare: (id: string): string => `/api/bundles/${e(id)}/compare`,
  comments: (id: string): string => `/api/bundles/${e(id)}/comments`,
  comment: (id: string, cid: string): string =>
    `/api/bundles/${e(id)}/comments/${e(cid)}`,
  replies: (id: string, cid: string): string =>
    `/api/bundles/${e(id)}/comments/${e(cid)}/replies`,
  resolve: (id: string, cid: string): string =>
    `/api/bundles/${e(id)}/comments/${e(cid)}/resolve`,
  reopen: (id: string, cid: string): string =>
    `/api/bundles/${e(id)}/comments/${e(cid)}/reopen`,
  reviews: (id: string): string => `/api/bundles/${e(id)}/reviews`,
} as const;

/** The web's path of a change's version (what `publish` answers as `url`). */
export const webPath = (id: string, version?: number): string =>
  version === undefined ? `/c/${e(id)}` : `/c/${e(id)}/v/${version}`;
