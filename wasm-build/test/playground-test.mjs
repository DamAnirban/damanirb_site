// End-to-end test for the Verilog playground (/practice/playground/) against
// the built site, through the UI in a real browser.
//
// Usage: npm run build (in damanirb_site), then
//   PLAYWRIGHT_FROM=/path/to/package.json node playground-test.mjs [chrome|firefox] [screenshot-dir]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(process.env.PLAYWRIGHT_FROM ?? import.meta.url);
const { chromium, firefox } = require('playwright');

const here = fileURLToPath(new URL('.', import.meta.url));
const root = resolve(here, '../../dist');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path.endsWith('/')) path += 'index.html';
  else if (!extname(path)) path += '/index.html';
  const file = normalize(join(root, path));
  if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
}).listen(0);
const origin = `http://localhost:${server.address().port}`;
const url = `${origin}/practice/playground/`;

const which = process.argv[2] ?? 'chrome';
const shots = process.argv[3];
const browser = which === 'firefox' ? await firefox.launch() : await chromium.launch({ channel: 'chrome' });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await context.newPage();
const errors = [];
const internal = t => t.includes('chrome://');
page.on('pageerror', e => errors.push(String(e)));
page.on('console', m => { if (m.type() === 'error' && !internal(m.text())) errors.push(m.text()); });
page.on('response', r => { if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${new URL(r.url()).pathname}`); });
page.on('dialog', d => d.accept());

const KEY = 'practice:playground';
async function openWith(ws) {
  await page.goto(url);
  await page.evaluate(([k, v]) => (v ? localStorage.setItem(k, v) : localStorage.removeItem(k)), [KEY, ws ? JSON.stringify(ws) : null]);
  await page.goto(url);
  await page.waitForSelector('.cm-content');
  await page.waitForFunction(() => document.getElementById('sim-status').dataset.state === 'ready', null, { timeout: 30000 });
}
async function press(button, timeout = 20000) {
  await page.click(`#${button}`);
  await page.waitForFunction(() => !document.getElementById('run').disabled && !/…$/.test(document.getElementById('summary').innerText.trim()), null, { timeout });
  return page.evaluate(() => ({
    summary: document.getElementById('summary').innerText,
    log: document.getElementById('log').innerText,
    problems: [...document.querySelectorAll('#problems li')].map(li => li.innerText),
    tabs: [...document.querySelectorAll('.tab-name')].map(t => t.innerText.replace(/\s+/g, ' ').trim()),
    active: document.querySelector('.tab.active .tab-name')?.childNodes[0]?.textContent,
    lintErrors: document.querySelectorAll('.cm-lint-marker-error').length,
    vcd: document.querySelector('#actions a[download]')?.getAttribute('download') ?? null,
  }));
}
const tabNames = () => page.$$eval('.tab-name', ts => ts.map(t => t.childNodes[0].textContent));

const out = {};

// Default example: Run.
await openWith(null);
out.defaults = await press('run');
if (shots) await page.screenshot({ path: `${shots}/playground-run-${which}.png` });

// Compile only.
out.compileOnly = await press('compile');

// Several files: include, $readmemh, error in a second file, top module.
const multi = {
  active: 'tb.v', top: '',
  files: [
    { name: 'adder.v', text: '`include "defs.vh"\nmodule adder(input [`WIDTH-1:0] a, b, output [`WIDTH-1:0] y);\n  assign y = a + b\nendmodule\n' },
    { name: 'defs.vh', text: '`define WIDTH 8\n' },
    { name: 'mem.hex', text: '0a\n14\n1e\n' },
    { name: 'tb.v', text: 'module tb;\n  reg [7:0] mem [0:2];\n  wire [7:0] y;\n  adder u (.a(mem[0]), .b(mem[2]), .y(y));\n  initial begin\n    $readmemh("mem.hex", mem);\n    #1 $display("y=%0d", y);\n    $finish;\n  end\nendmodule\nmodule other; initial $display("other top ran"); endmodule\n' },
  ],
};
await openWith(multi);
out.error = await press('compile');
const jump = page.locator('#problems li button').first();
out.errorJumpLabel = await jump.innerText();
await jump.click();
out.afterJump = await page.evaluate(() => ({
  active: document.querySelector('.tab.active .tab-name').childNodes[0].textContent,
  lintErrors: document.querySelectorAll('.cm-lint-marker-error').length,
  badge: document.querySelector('.tab.active .tab-errors')?.textContent ?? null,
}));
if (shots) await page.screenshot({ path: `${shots}/playground-error-${which}.png` });

multi.files[0].text = multi.files[0].text.replace('a + b\n', 'a + b;\n');
multi.top = 'tb';
await openWith(multi);
out.topValue = await page.inputValue('#top');
out.multi = await press('run');

// New file through the UI: + then type a name.
await page.click('#add-file');
await page.waitForSelector('.tab-input');
await page.fill('.tab-input', 'notes.sv');
await page.keyboard.press('Enter');
out.afterAdd = await tabNames();
// Rename by double-click.
await page.dblclick('.tab.active .tab-name');
await page.fill('.tab-input', 'extra.sv');
await page.keyboard.press('Enter');
out.afterRename = await tabNames();
// Delete it.
await page.click('.tab.active .tab-close');
out.afterDelete = await tabNames();

// Persists across reloads.
await page.reload();
await page.waitForSelector('.cm-content');
out.afterReload = { tabs: await tabNames(), top: await page.inputValue('#top') };

// Download files: a valid zip with every file.
const [download] = await Promise.all([page.waitForEvent('download'), page.click('#download')]);
const zipPath = await download.path();
out.zip = { name: download.suggestedFilename(), list: execFileSync('python3', ['-c', 'import sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print(",".join(sorted(z.namelist())))', zipPath]).toString().trim() };

// Never-ending simulation: times out at 10 s, then Run works again.
await openWith({ active: 'tb.v', top: '', files: [{ name: 'tb.v', text: 'module tb; reg clk = 0; always #5 clk = ~clk; endmodule\n' }] });
const t = Date.now();
out.timeout = await press('run', 30000);
out.timeout.seconds = Math.round((Date.now() - t) / 100) / 10;
await openWith(null);
out.afterTimeout = await press('run');

// Sidebar: Playground link at the top, highlighted here; reachable from a problem page.
out.sidebar = await page.evaluate(() => ({
  first: document.querySelector('#problem-list a')?.getAttribute('href'),
  current: document.querySelector('.sidebar-playground')?.getAttribute('aria-current'),
}));
await page.goto(`${origin}/practice/mux2/`);
await page.click('.sidebar-playground');
await page.waitForURL('**/practice/playground/');
out.fromProblem = new URL(page.url()).pathname;

if (shots) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await page.waitForSelector('.cm-content');
  await page.screenshot({ path: `${shots}/playground-mobile-${which}.png`, fullPage: true });
}

console.log(`browser: ${which} ${browser.version()}`);
console.log(JSON.stringify(out, null, 2));
if (errors.length) console.log('page errors:', errors);
await browser.close();
server.close();

const checks = [
  ['default example runs: monitor lines, finished, VCD', /Simulation finished/.test(out.defaults.summary) && /t=\d+ rst=0 q=\d+/.test(out.defaults.log) && out.defaults.vcd === 'waves.vcd'],
  ['Compile checks without simulating', /^Compiled/.test(out.compileOnly.summary) && !/t=\d+/.test(out.compileOnly.log)],
  ['error in another file: listed as adder.v:<line>, tab badge', /Compile failed/.test(out.error.summary) && /^adder\.v:\d+$/.test(out.errorJumpLabel)],
  ['clicking the error opens that file and marks the line', out.afterJump.active === 'adder.v' && out.afterJump.lintErrors > 0 && out.afterJump.badge !== null],
  ['include + $readmemh + top module', out.topValue === 'tb' && /^y=40$/m.test(out.multi.log) && !/other top ran/.test(out.multi.log)],
  ['add, rename and delete files', out.afterAdd.includes('notes.sv') && out.afterRename.includes('extra.sv') && !out.afterRename.includes('notes.sv') && !out.afterDelete.includes('extra.sv')],
  ['files and top module persist after reload', out.afterReload.tabs.join() === 'adder.v,defs.vh,mem.hex,tb.v' && out.afterReload.top === 'tb'],
  ['Download files: valid zip with every file', out.zip.name === 'playground.zip' && out.zip.list === 'adder.v,defs.vh,mem.hex,tb.v'],
  ['never-ending simulation times out at ~10 s', /Stopped after 10 seconds/.test(out.timeout.summary) && out.timeout.seconds < 12],
  ['Run works after the timeout', /Simulation finished/.test(out.afterTimeout.summary)],
  ['sidebar: Playground first and current; reachable from a problem', out.sidebar.first === '/practice/playground/' && out.sidebar.current === 'page' && out.fromProblem === '/practice/playground/'],
  ['no page errors', errors.length === 0],
];
let failed = 0;
for (const [name, ok] of checks) { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); if (!ok) failed++; }
process.exit(failed ? 1 : 0);
