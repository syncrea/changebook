/** The facts every page of the site shares. */
export interface SiteConfig {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly repositoryUrl: string;
  readonly installCommand: string;
}

export const SITE: SiteConfig = {
  name: 'changebook',
  title: 'changebook: own what your coding agents build',
  description:
    'A review tool for the work of your coding agents: each change as a guided story with diagrams, the patch and the spec, your comments anchored to it, and the agent answering with the next version. Open source, Apache-2.0.',
  repositoryUrl: 'https://github.com/syncrea/changebook',
  installCommand: 'npx -y @syncrea/changebook serve',
};

/** A file of the repository on GitHub (its main branch). */
export const repoFile = (path: string): string =>
  `${SITE.repositoryUrl}/blob/main/${path}`;

/**
 * A path of this site under its base (`/`, from astro.config.mjs): `withBase('get-started/')` is `/get-started/`,
 * `withBase('')` the home page. Every internal link and asset goes through it.
 */
export const withBase = (path: string): string =>
  `${import.meta.env.BASE_URL.replace(/\/$/, '')}/${path.replace(/^\//, '')}`;

/** The top navigation, besides the wordmark's link home. */
export const NAV: readonly { readonly href: string; readonly label: string }[] =
  [
    { href: 'get-started/', label: 'Get started' },
    { href: 'changelog/', label: 'Changelog' },
    { href: SITE.repositoryUrl, label: 'GitHub' },
  ];
