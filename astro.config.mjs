// @ts-check
import { defineConfig } from 'astro/config';

import tailwindcss from '@tailwindcss/vite';

import sitemap from '@astrojs/sitemap';
import { PROBLEMS } from './src/data/practice/index.js';

// https://astro.build/config
export default defineConfig({
  site: 'https://anirbandam.com',

  // /practice has no page of its own: it opens the first problem.
  redirects: {
    '/practice': `/practice/${PROBLEMS[0].id}/`,
  },

  prefetch: {
    prefetchAll: true,
    defaultStrategy: 'viewport'
  },

  vite: {
    plugins: [tailwindcss()]
  },

  integrations: [sitemap()]
});