// End-to-end acceptance test for the practice page (src/pages/practice/index.astro),
// driven through the UI in a real browser against the built site.
//
// Usage: npm run build (in damanirb_site), then
//   PLAYWRIGHT_FROM=/path/to/package.json node practice-test.mjs [chrome|firefox] [screenshot-dir]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(process.env.PLAYWRIGHT_FROM ?? import.meta.url);
const { chromium, firefox } = require('playwright');

const here = fileURLToPath(new URL('.', import.meta.url));
const root = resolve(here, '../../dist');
const reference = await readFile(join(here, 'solutions/counter-4bit.v'), 'utf8');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml' };

const hits = {};
const server = createServer(async (req, res) => {
  let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  hits[path] = (hits[path] ?? 0) + 1;
  if (path.endsWith('/')) path += 'index.html';               // like Netlify:
  else if (!extname(path)) path += '/index.html';             // /blog -> /blog/index.html
  const file = normalize(join(root, path));
  if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
  try {
    const body = await readFile(file);
    const cache = path.startsWith('/practice/sim/bin/') ? 'public, max-age=31536000, immutable' : 'no-cache';
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'cache-control': cache });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
}).listen(0);
const base = `http://localhost:${server.address().port}/practice/counter-4bit/`;

const which = process.argv[2] ?? 'chrome';
const shots = process.argv[3];
const browser = which === 'firefox' ? await firefox.launch() : await chromium.launch({ channel: 'chrome' });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await context.newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e)));
const internal = t => t.includes('chrome://'); // the browser's own automation code, not the page
page.on('console', m => { if (m.type() === 'error' && !internal(m.text())) errors.push(m.text()); });
page.on('response', r => { if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${new URL(r.url()).pathname}`); });

const KEY = 'practice:counter-4bit:code';
async function openWith(code) {
  await page.goto(base);
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, code]);
  await page.goto(base);
  await page.waitForSelector('.cm-content');
}
async function runAndWait(timeout = 20000) {
  await page.click('#run');
  await page.waitForFunction(() => !document.getElementById('run').disabled && !document.querySelector('#results').textContent.includes('Running…'), null, { timeout });
  return page.evaluate(() => ({
    text: document.getElementById('results').innerText,
    pass: document.querySelectorAll('.tests li.pass').length,
    fail: document.querySelectorAll('.tests li.fail').length,
    lintErrors: document.querySelectorAll('.cm-lint-marker-error').length,
    vcdLink: document.querySelector('.actions a[download]')?.getAttribute('download') ?? null,
    runEnabled: !document.getElementById('run').disabled,
    stopEnabled: !document.getElementById('stop').disabled,
  }));
}

const out = {};
// 1. Correct counter.
await openWith(reference);
out.statusText = await page.waitForFunction(() => document.getElementById('sim-status').dataset.state === 'ready', null, { timeout: 30000 })
  .then(() => page.textContent('#sim-status'));
out.correct = await runAndWait();
if (shots) await page.screenshot({ path: `${shots}/practice-pass-${which}.png` });

// 5. VCD download.
if (out.correct.vcdLink) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('.actions a[download]')]);
  const body = await readFile(await download.path(), 'utf8');
  out.vcd = { name: download.suggestedFilename(), bytes: body.length, valid: body.includes('$enddefinitions') && body.includes('$var') };
}

// 2. Off-by-one bug (counts by 2).
await openWith(reference.replace("q + 4'd1", "q + 4'd2"));
out.bug = await runAndWait();
if (shots) await page.screenshot({ path: `${shots}/practice-fail-${which}.png` });

// 3. Syntax error (missing semicolon on line 9).
await openWith(reference.replace("q <= 4'd0;", "q <= 4'd0"));
out.syntax = await runAndWait();
if (shots) await page.screenshot({ path: `${shots}/practice-syntax-${which}.png` });

// 3b. Wrong module name: errors come from the testbench, with a hint.
await openWith(reference.replace('module counter', 'module my_counter'));
out.wrongName = await runAndWait();

// 4. The literal `initial forever #1;`: our testbench calls $finish, so it still ends.
await openWith(reference.replace('endmodule', 'initial forever #1;\nendmodule'));
out.foreverDelay = await runAndWait();

// 4b. A zero-delay infinite loop never lets time advance: must time out at 10 s and recover.
const spin = reference.replace('endmodule', 'integer spin = 0;\ninitial while (1) spin = spin + 1;\nendmodule');
await openWith(spin);
let t = Date.now();
out.hang = await runAndWait(30000);
out.hang.seconds = Math.round((Date.now() - t) / 100) / 10;
await openWith(reference);
out.afterHang = await runAndWait();

// Stop button.
await openWith(spin);
await page.click('#run');
await page.waitForTimeout(1000);
out.stopButtonEnabledWhileRunning = await page.isEnabled('#stop');
await page.click('#stop');
await page.waitForFunction(() => !document.getElementById('run').disabled);
out.stop = await page.evaluate(() => document.getElementById('results').innerText);

// 6. Reload: simulator binaries come from the Service Worker cache.
await page.evaluate(() => navigator.serviceWorker.ready);
const before = Object.entries(hits).filter(([p]) => p.endsWith('.wasm')).reduce((a, [, n]) => a + n, 0);
await page.reload();
await page.waitForFunction(() => document.getElementById('sim-status').dataset.state === 'ready', null, { timeout: 30000 });
const after = Object.entries(hits).filter(([p]) => p.endsWith('.wasm')).reduce((a, [, n]) => a + n, 0);
out.reload = { controlled: await page.evaluate(() => !!navigator.serviceWorker.controller), newWasmRequests: after - before };

// Every problem page: the reference solution passes all tests, the problem is
// ticked as solved in the sidebar, and the overview counts it.
const ids = ['mux2', 'full-adder', 'decoder-2to4', 'dff-async-reset', 'counter-4bit', 'seq-detector-101'];
const origin = new URL(base).origin;
out.allProblems = {};
for (const id of ids) {
  const solution = await readFile(join(here, `solutions/${id}.v`), 'utf8');
  await page.goto(`${origin}/practice/${id}/`);
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [`practice:${id}:code`, solution]);
  await page.goto(`${origin}/practice/${id}/`);
  await page.waitForSelector('.cm-content');
  const r = await runAndWait(30000);
  const ticked = await page.evaluate(i => document.querySelector(`.sidebar [data-problem="${i}"]`)?.classList.contains('solved'), id);
  out.allProblems[id] = { allPass: /All \d+ tests passed/.test(r.text) && r.fail === 0, ticked };
  if (shots && id === 'seq-detector-101') await page.screenshot({ path: `${shots}/practice-sidebar-${which}.png` });
}
// Typing then reloading straight away keeps the code (pending save is flushed).
await page.goto(`${origin}/practice/mux2/`);
await page.waitForSelector('.cm-content');
await page.click('.cm-content');
await page.keyboard.press('Control+End');
await page.keyboard.type('// saved-before-reload');
await page.reload();
await page.waitForSelector('.cm-content');
out.quickReload = await page.evaluate(() => document.querySelector('.cm-content').innerText.includes('// saved-before-reload'));

// /practice opens the first problem.
await page.goto(`${origin}/practice`);
await page.waitForURL('**/practice/mux2/');
out.redirect = new URL(page.url()).pathname;

// The sidebar collapses to a rail, and stays collapsed on the next page.
await page.waitForSelector('#sidebar-toggle');
await page.click('#sidebar-toggle');
await page.waitForTimeout(400); // width animation
const railWidth = await page.evaluate(() => document.getElementById('problem-nav').getBoundingClientRect().width);
await page.goto(`${origin}/practice/full-adder/`);
await page.waitForSelector('#problem-nav');
out.sidebar = {
  railWidth,
  collapsedAfterNav: await page.evaluate(() => document.getElementById('problem-nav').classList.contains('collapsed')),
  expanded: await page.getAttribute('#sidebar-toggle', 'aria-expanded'),
  leftEdge: await page.evaluate(() => document.getElementById('problem-nav').getBoundingClientRect().left),
};
if (shots) await page.screenshot({ path: `${shots}/practice-collapsed-${which}.png` });
await page.click('#sidebar-toggle'); // open again for later checks

// Mobile layout screenshot.
if (shots) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${origin}/practice/counter-4bit/`);
  await page.waitForSelector('.cm-content');
  await page.screenshot({ path: `${shots}/practice-mobile-${which}.png`, fullPage: true });
}

console.log(`browser: ${which} ${browser.version()}`);
console.log(JSON.stringify(out, null, 2));
if (errors.length) console.log('page errors:', errors);
await browser.close();
server.close();

const checks = [
  ['1. correct counter: all 12 tests PASS', out.correct.pass === 12 && out.correct.fail === 0 && /All 12 tests passed/.test(out.correct.text)],
  ['2. off-by-one bug: the right tests FAIL with expected vs got', out.bug.fail > 0 && /expected q = \d+, got q = \d+/.test(out.bug.text) && /Test 1: reset clears the counter/.test(out.bug.text)],
  ['3. syntax error: compile error with line number, marked in editor', /Compile error/.test(out.syntax.text) && /Line \d+/.test(out.syntax.text) && out.syntax.lintErrors > 0],
  ['3b. wrong module name: testbench error + hint', /named counter/.test(out.wrongName.text)],
  ['4. initial forever #1 with testbench $finish: completes', out.foreverDelay.pass === 12],
  ['4. zero-delay loop: times out cleanly at ~10 s, UI recovers', /Stopped after 10 seconds/.test(out.hang.text) && out.hang.runEnabled && !out.hang.stopEnabled && out.hang.seconds < 12],
  ['4. next run works after the timeout', out.afterHang.pass === 12],
  ['Stop button ends a running simulation', out.stopButtonEnabledWhileRunning && /^Stopped\.$/.test(out.stop.trim())],
  ['5. VCD offered as a download and valid', out.vcd?.valid === true && out.vcd.name === 'waves.vcd'],
  ['6. reload: controlled by Service Worker, zero .wasm requests', out.reload.controlled && out.reload.newWasmRequests === 0],
  ['all 6 problems: reference passes, sidebar ticks it', Object.values(out.allProblems).length === 6 && Object.values(out.allProblems).every(p => p.allPass && p.ticked)],
  ['code typed just before a reload is kept', out.quickReload === true],
  ['/practice opens the first problem', out.redirect === '/practice/mux2/'],
  ['sidebar collapses to a rail at the left edge and stays collapsed', out.sidebar.railWidth < 60 && out.sidebar.collapsedAfterNav && out.sidebar.expanded === 'false' && out.sidebar.leftEdge === 0],
  ['no page errors', errors.length === 0],
];
let failed = 0;
for (const [name, ok] of checks) { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); if (!ok) failed++; }
process.exit(failed ? 1 : 0);
