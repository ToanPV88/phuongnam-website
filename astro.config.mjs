import { defineConfig } from 'astro/config';

const site = process.env.SITE_URL || 'http://localhost:8787';
export default defineConfig({
  site,
  output: 'static',
  trailingSlash: 'always',
  build: { format: 'directory', inlineStylesheets: 'always' },
  compressHTML: true,
  vite: { build: { assetsInlineLimit: 0 } },
});
