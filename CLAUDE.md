# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Personal portfolio site for anirbandam.com — a fully static Astro 7 site styled with Tailwind CSS v4, deployed on Netlify.

## Commands

- `npm run dev` — dev server at `localhost:4321`. When starting it from an agent, use background mode: `astro dev --background`, managed with `astro dev stop`, `astro dev status`, `astro dev logs`.
- `npm run build` — production build to `dist/` (this is also Netlify's build command; Node 22, `>=22.12.0` required).
- `npm run preview` — serve the built `dist/` locally.

There is no lint or test setup. `npm run build` is the main verification step (TypeScript uses `astro/tsconfigs/strict`).

## Architecture

- **Routing**: file-based, one `.astro` file per page in `src/pages/`. Every page wraps its content in `src/layouts/Layout.astro`, which requires `title` and `description` props and derives canonical URL, Open Graph, and Twitter meta from them — so pages set SEO only through those two props.
- **Layout** also injects `Nav` and `Footer`, the skip-to-content link (targets `#main`), and preloads the two latin woff2 font files. Nav links are hard-coded arrays in `src/components/Nav.astro`: `navItems` for top-level pages and `tools` for the "Common Tools" dropdown (a non-link button that opens on hover, or by tap/Enter for touch and keyboard users). New pages must be added there (and to the footer if relevant) manually.
- **Content (Blog + VLSI)**: Astro content collections defined in `src/content.config.ts`: `blog` (articles and videos; a video can be lesson N of a track) and `tracks` (ordered lesson outlines, with an optional 16:9 `cover` from `src/assets/images/tracks/` shown on top of `TrackCard`). `src/lib/content.ts` is the single place that loads them: it hides `draft: true` entries from production builds (they still show in dev) and matches each track's `outline` against published lesson posts to derive status and progress. Pages: `/blog`, `/blog/[...slug]`, `/vlsi`, `/vlsi/[track]`. `src/content/HOW-TO.md` is the author guide for adding posts, PDFs (`public/pdfs/`) and tracks. The five tracks in `src/content/tracks/` are real (live as a "Coming soon" roadmap, ordered by their `order` field); Getting into VLSI has real published lessons (one post per YouTube video, numbered in publish order, with slide PDFs in `public/pdfs/`); the posts marked `draft: true` in `src/content/blog/` are samples to replace.
- **YouTube** embeds go through `src/components/YouTube.astro`, a click-to-load facade: nothing is requested from Google until play, then the iframe uses youtube-nocookie.com. Keep it that way; the privacy policy describes this behaviour. For the same reason, YouTube thumbnails are never hotlinked: a video post's real thumbnail is downloaded once into `src/assets/images/youtube/<post>.jpg` and set as the post's `cover`, which `PostCover.astro` shows on cards and `YouTube.astro` shows as the player poster (with a centered, semi-transparent rounded-rectangle play button). Posts without a `cover` get a generated tile. `src/data/site.ts` holds site-wide links (YouTube channel `@AnirbanDamVLSI`, LinkedIn) used by the VLSI page, lesson pages, Contact page and footer; a `null` value hides whatever uses it.
- **Nav** collapses into a menu button below `md`; the desktop list and mobile panel are both rendered from `navItems`/`tools` in `Nav.astro`.
- **Tools** live under `src/pages/tools/` and are registered (with an inline SVG `icon`) in the `tools` array in `Nav.astro`. The Pomodoro timer is fully client-side; it derives time from an end timestamp so background tabs don't drift, and stores settings and today's tally in `localStorage` only. Its lofi music is synthesised live by `src/lib/lofi.ts` (Web Audio, no audio files or third-party requests); vibes are chord progressions in the `VIBES` map. The Work Week calendar is built at build time from `src/lib/workWeek.ts` (Sun–Sat weeks, ww1 = the week containing Jan 1, so late-December days can be ww1 of the next year — this matches the team's convention, not ISO 8601; the years shown are the `YEARS` array in the page, each rendered as a slide switched by the edge arrows or arrow keys). On desktop the page is locked to one viewport height (`calc(100dvh-73px)`, the nav height) so the year fits without scrolling; "today" is highlighted client-side in the viewer's timezone.
- **Styling**: Tailwind v4 via the `@tailwindcss/vite` plugin — no `tailwind.config.js`. Design tokens live in the `@theme` block of `src/styles/global.css` and produce utilities like `bg-canvas`, `text-primary`, `bg-blush`, `text-coral`, `font-display`, `font-body`. Use these tokens rather than raw hex values.
- **Color contrast rule** (from `global.css`): `secondary` and `coral` fail 3:1 against `canvas`, so use them only decoratively (borders, rings, icons, eyebrow accents) — never as body text on a light fill. `gold` is a CTA accent for dark fills only (the homepage "Start learning VLSI" arrow), matching the neon track-cover art.
- **Visual system**: `Layout.astro` draws a shared page-top backdrop (dot grid via the `bg-dots` utility plus blurred blush/secondary blobs) behind every page, so page sections should keep transparent backgrounds at the top. Section eyebrows are a coral dash + `text-primary` uppercase label. `CircuitTraces.astro` is a decorative SVG coloured via `text-*`. Custom utilities (`bg-dots`, `mask-fade-*`) and animations (`animate-float`, `animate-spin-slow`) are defined in `global.css`.
- **Scroll reveal**: add `data-reveal` (optionally `style="--reveal-delay: 100ms"`) to fade an element in on scroll. Elements are hidden only when `<html>` has the `js` class (set inline in the head), and the reveal sets its own `transition`, so put `data-reveal` on a wrapper rather than on an element with hover transitions.
- **Homepage hero** CTAs: "Start learning VLSI" (→ `/vlsi`) and "Get in Touch", with background art cropped from the Getting into VLSI cover (`src/assets/images/cta-roadmap.jpg`), followed by a full-width "Latest lessons" section (its own `<section>` below the hero, with an "All lessons" link to `/blog`): playlist-style rows (same look as the track page lesson list), side by side on `lg`, for the two newest published video posts with a `track` (computed at build time in `index.astro`, so it updates with each new lesson).
- **Homepage gallery** (`Workbench.astro`, headed "Gallery / From the Workbench") is driven by `src/data/workbench.ts`; the first photo gets the large bento tile and a native `<dialog>` viewer handles arrows/swipe/Escape. Photos in `src/assets/images/workbench/` must be resized (~2400px max) and stripped of EXIF/GPS before committing, since the repo is public: `convert in.jpg -auto-orient -resize '2400x2400>' -strip -quality 85 out.jpg`.
- **Accessibility conventions**: interactive elements consistently use `focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-<bg>`; match the offset color to the background the element sits on. Global CSS disables animations under `prefers-reduced-motion`.
- **Images**: source images live in `src/assets/images/` and are rendered with `<Picture>` from `astro:assets` using `formats={['avif', 'webp']}`. `<Picture>` lazy-loads by default, so an image that is the page's first-screen hero (the lesson-page video poster, the first blog card via `PostCard`'s `priority` prop) is set to `loading="eager"` + `fetchpriority="high"`. Don't put `data-reveal` on above-the-fold content: it hides it until scrolled into view on small screens. Only favicons and `robots.txt` go in `public/`.
- **Fonts**: self-hosted via `@fontsource-variable` (Inter for body, Space Grotesk for `h1`–`h4`/display) — no external font CDN.
- **Config**: `astro.config.mjs` sets `site` (used for canonical URLs and the `@astrojs/sitemap` integration) and enables `prefetchAll` with the `viewport` strategy.
- **Deployment**: `netlify.toml` defines the build and long-lived cache headers for `/_astro/*` (content-hashed) and favicons.
- The privacy policy states the site sets no cookies, has no forms, and collects no personal data; adding analytics, forms, or third-party embeds means updating `src/pages/privacy-policy.astro` too.

## Astro documentation

Full docs: https://docs.astro.build. Consult before related work:

- [Routing, dynamic routes, middleware](https://docs.astro.build/en/guides/routing/)
- [Astro components](https://docs.astro.build/en/basics/astro-components/)
- [Framework components (React, Vue, Svelte…)](https://docs.astro.build/en/guides/framework-components/)
- [Content collections](https://docs.astro.build/en/guides/content-collections/)
- [Styling and Tailwind](https://docs.astro.build/en/guides/styling/)
- [Internationalization](https://docs.astro.build/en/guides/internationalization/)
