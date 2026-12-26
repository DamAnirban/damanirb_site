// @ts-check
import { writeFile } from 'node:fs/promises';
import { defineConfig } from 'astro/config';

import tailwindcss from '@tailwindcss/vite';

import sitemap from '@astrojs/sitemap';
import { PROBLEMS } from './src/data/practice/index.js';

// /practice has no page of its own: it opens the first problem.
const redirects = {
  '/practice': `/practice/${PROBLEMS[0].id}/`,
};

// On a static site Astro turns each redirect into an HTML page that flashes
// white before moving on. This also writes them to dist/_redirects, so Netlify
// redirects on the server instead. 302, because the first problem may change;
// "!" makes the rule win over Astro's HTML page (still used by `npm run preview`).
/** @type {import('astro').AstroIntegration} */
const netlifyRedirects = {
  name: 'netlify-redirects',
  hooks: {
    'astro:build:done': async ({ dir }) => {
      const rules = Object.entries(redirects).map(([from, to]) => `${from} ${to} 302!\n`);
      await writeFile(new URL('_redirects', dir), rules.join(''));
    },
  },
};

// https://astro.build/config
export default defineConfig({
  site: 'https://anirbandam.com',

  redirects,

  prefetch: {
    prefetchAll: true,
    defaultStrategy: 'viewport'
  },

  vite: {
    plugins: [tailwindcss()]
  },

  integrations: [sitemap(), netlifyRedirects]
});