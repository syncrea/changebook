import mdx from '@astrojs/mdx';
import { defineConfig } from 'astro/config';

// The changebook website, served by GitHub Pages at https://changebook.syncrea.ch (this repository's Pages with its own
// domain, set in the repository's Pages settings; https://syncrea.ch/changebook redirects there). Every internal link
// and asset goes through `import.meta.env.BASE_URL`, so the site could move under a base path again.
// https://docs.astro.build/en/reference/configuration-reference/
export default defineConfig({
  site: 'https://changebook.syncrea.ch',
  base: '/',
  output: 'static',
  trailingSlash: 'ignore',
  build: {
    format: 'directory',
    inlineStylesheets: 'auto',
  },
  integrations: [mdx()],
  devToolbar: { enabled: false },
  // The screenshots in public/ are optimised once (scripts/shots.ts); Astro's image service (sharp) is not used.
  image: { service: { entrypoint: 'astro/assets/services/noop' } },
  vite: {
    build: {
      // Keep the fonts as cacheable files instead of base64 inside the CSS.
      assetsInlineLimit: 0,
    },
  },
});
