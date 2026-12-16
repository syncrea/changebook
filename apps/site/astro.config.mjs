import mdx from '@astrojs/mdx';
import { defineConfig } from 'astro/config';

// The changebook website, served by GitHub Pages at https://syncrea.ch/changebook (the organisation's Pages domain,
// this repository's Pages under /changebook). Every internal link and asset goes through `import.meta.env.BASE_URL`.
// https://docs.astro.build/en/reference/configuration-reference/
export default defineConfig({
  site: 'https://syncrea.ch',
  base: '/changebook',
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
