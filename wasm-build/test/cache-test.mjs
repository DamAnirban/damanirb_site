// Browser test for loading and caching (Phase 3): loader states, Service
// Worker cache, second load served without the network, old-version cleanup,
// idle preload, and the fallback when WASM can't load.
//
// Usage: PLAYWRIGHT_FROM=/path/to/package.json node cache-test.mjs [chrome|firefox]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(process.env.PLAYWRIGHT_FROM ?? import.meta.url);
const { chromium, firefox } = require('playwright');

const here = fileURLToPath(new URL('.', import.meta.url));
const root = resolve(here, '../../public');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json' };

// Test pages live under /practice/ so the Service Worker controls them.
const pages = {
  '/practice/t-load.html': `<!doctype html><meta charset="utf-8"><div id="status"></div>
<script type="module">
import { createSim, registerCache } from '/practice/sim/sim.js';
import { mountSimStatus } from '/practice/sim/loader.js';
const states = [];
const el = document.getElementById('status');
new MutationObserver(() => {
  const s = el.dataset.state + ': ' + el.querySelector('.sim-status-label').textContent;
  if (states.at(-1) !== s) states.push(s);
}).observe(el, { subtree: true, childList: true, characterData: true, attributes: true });
if (!sessionStorage.seeded) { await caches.open('practice-sim-v0'); sessionStorage.seeded = 1; } // pretend an old version was cached
registerCache();
const t = performance.now();
const ok = await mountSimStatus(el, createSim()).ready;
window.result = { ok, ms: Math.round(performance.now() - t), states };
</script>`,
  '/practice/t-preload.html': `<!doctype html><meta charset="utf-8">
<script type="module">
import { createSim } from '/practice/sim/sim.js';
const sim = createSim();
sim.preload();
await new Promise(r => setTimeout(r, 2500));
const t = performance.now();
await sim.init();
window.result = { initAfterPreloadMs: Math.round(performance.now() - t) };
</script>`,
  '/practice/t-fallback.html': `<!doctype html><meta charset="utf-8"><div id="status"></div>
<script type="module">
import { createSim } from '/practice/sim/sim.js';
import { mountSimStatus } from '/practice/sim/loader.js';
const el = document.getElementById('status');
const ok = await mountSimStatus(el, createSim({ version: 'v999' })).ready;
window.result = { ok, state: el.dataset.state, text: el.textContent, link: el.querySelector('a')?.href };
</script>`,
};

const hits = {};
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  hits[path] = (hits[path] ?? 0) + 1;
  if (pages[path]) { res.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-cache' }); return res.end(pages[path]); }
  const file = normalize(join(root, path));
  if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
  try {
    const body = await readFile(file);
    // Same cache headers as netlify.toml.
    const cache = path.startsWith('/practice/sim/bin/') ? 'public, max-age=31536000, immutable' : 'no-cache';
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'content-length': body.length, 'cache-control': cache });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
}).listen(0);
const base = `http://localhost:${server.address().port}`;

const which = process.argv[2] ?? 'chrome';
const browser = which === 'firefox' ? await firefox.launch() : await chromium.launch({ channel: 'chrome' });
const context = await browser.newContext();
const tab = await context.newPage();
const errors = [];
tab.on('pageerror', e => errors.push(String(e)));
const wasmHits = () => Object.entries(hits).filter(([p]) => p.endsWith('.wasm')).reduce((a, [, n]) => a + n, 0);
const load = async path => {
  await tab.goto(base + path);
  await tab.waitForFunction(() => window.result, null, { timeout: 30000 });
  return tab.evaluate(() => window.result);
};

const out = {};
out.first = await load('/practice/t-load.html');
out.first.wasmHits = wasmHits();
// Wait for the Service Worker to finish installing and take control.
await tab.evaluate(() => navigator.serviceWorker.ready);
await tab.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 });
out.cachesAfterInstall = await tab.evaluate(() => caches.keys());
out.wasmHitsAfterInstall = wasmHits();

const before = wasmHits();
out.second = await load('/practice/t-load.html');
out.second.newWasmHits = wasmHits() - before;
out.second.controlled = await tab.evaluate(() => !!navigator.serviceWorker.controller);

out.preload = await load('/practice/t-preload.html');
out.fallback = await load('/practice/t-fallback.html');

console.log(`browser: ${which} ${browser.version()}`);
console.log(JSON.stringify(out, null, 2));
if (errors.length) console.log('page errors:', errors);
await browser.close();
server.close();

const firstStates = out.first.states.join(' | ');
const checks = [
  ['first load shows Downloading X / Y MB, Initializing, Ready', /Downloading simulator… [\d.]+ \/ 3\.2 MB/.test(firstStates) && firstStates.includes('init: Initializing…') && out.first.states.at(-1) === 'ready: Ready ✓'],
  ['Service Worker cached the binaries (old v0 cache deleted)', out.cachesAfterInstall.includes('practice-sim-v1') && !out.cachesAfterInstall.includes('practice-sim-v0')],
  ['second load: page controlled, zero .wasm requests to the server', out.second.controlled && out.second.newWasmHits === 0 && out.second.ok],
  ['preload: init already done when needed', out.preload.initAfterPreloadMs < 50],
  ['fallback: error state with EDA Playground link', out.fallback.ok === false && out.fallback.state === 'error' && /edaplayground\.com/.test(out.fallback.link ?? '')],
];
let failed = 0;
for (const [name, ok] of checks) { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); if (!ok) failed++; }
process.exit(failed ? 1 : 0);
