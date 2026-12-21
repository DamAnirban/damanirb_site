// Browser test for the simulator runtime (public/practice/sim/sim.js + worker.js).
// Serves public/ on a local port, opens a test page in a real browser with
// Playwright and checks init/progress, grading, timeout, stop, output cap, VCD.
//
// Usage: node browser-test.mjs [chrome|firefox]
//   Needs the `playwright` package resolvable (e.g. NODE_PATH=/path/to/node_modules).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(process.env.PLAYWRIGHT_FROM ?? import.meta.url);
const { chromium, firefox } = require('playwright');

const here = fileURLToPath(new URL('.', import.meta.url));
const root = resolve(here, '../../public');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm' };

const page = `<!doctype html><meta charset="utf-8"><title>sim test</title>
<script type="module">
import { createSim } from '/practice/sim/sim.js';
const good = \`module counter(input clk, input rst, input en, output reg [3:0] q);
  always @(posedge clk) if (rst) q <= 4'd0; else if (en) q <= q + 4'd1;
endmodule\`;
const tb = \`module tb;
  reg clk = 0, rst = 1, en = 0; wire [3:0] q; reg [3:0] model; integer pass = 0, n = 0;
  counter dut(.clk(clk), .rst(rst), .en(en), .q(q));
  always #5 clk = ~clk;
  task check; begin n = n + 1;
    if (q === model) begin pass = pass + 1; $display("TEST %0d PASS", n); end
    else $display("TEST %0d FAIL expected=%0d got=%0d", n, model, q); end endtask
  initial begin
    $dumpfile("dump.vcd"); $dumpvars(0, tb);
    @(negedge clk); model = 0; check; rst = 0; en = 1;
    repeat (5) begin @(negedge clk); model = model + 1; check; end
    $display("SUMMARY %0d/%0d", pass, n); $finish;
  end
endmodule\`;
window.runTests = async () => {
  const out = {};
  const sim = createSim();
  const progress = [];
  let t = performance.now();
  await sim.init(p => progress.push(p));
  out.initMs = Math.round(performance.now() - t);
  out.progress = { events: progress.length, phases: [...new Set(progress.map(p => p.phase))],
    last: progress.filter(p => p.phase === 'download').at(-1) };

  const text = r => r.log.map(l => l.text).join('\\n');
  let r = await sim.run({ files: { 'design.v': good, 'tb.v': tb }, top: 'tb' });
  out.correctLog = r.log.slice(0, 6);
  out.correct = { status: r.status, ok: r.ok, summary: text(r).match(/SUMMARY .*/)?.[0], ms: r.ms,
    vcd: r.vcd?.map(v => [v.name, v.bytes, !!v.data]) };

  r = await sim.run({ files: { 'design.v': good.replace("q + 4'd1", "q + 4'd2"), 'tb.v': tb }, top: 'tb' });
  out.bug = { summary: text(r).match(/SUMMARY .*/)?.[0], firstFail: text(r).match(/TEST \\d+ FAIL.*/)?.[0] };

  r = await sim.run({ files: { 'design.v': good.replace('endmodule', 'wire x = ;\\nendmodule'), 'tb.v': tb }, top: 'tb' });
  out.syntax = { stage: r.stage, exitCode: r.exitCode, first: r.log[0]?.text };

  t = performance.now();
  r = await sim.run({ files: { 'hang.v': 'module hang; initial forever #1; endmodule' }, timeoutMs: 2000 });
  out.timeout = { status: r.status, ms: Math.round(performance.now() - t) };
  t = performance.now();
  r = await sim.run({ files: { 'design.v': good, 'tb.v': tb }, top: 'tb' });
  out.afterTimeout = { summary: text(r).match(/SUMMARY .*/)?.[0], ms: Math.round(performance.now() - t) };

  const p = sim.run({ files: { 'hang.v': 'module hang; integer i = 0; initial forever begin #1 i = i + 1; if (i % 100000 == 0) $display("tick %0d", i); end endmodule' } });
  await new Promise(res => setTimeout(res, 800));
  sim.stop();
  r = await p;
  out.stop = { status: r.status, sawPartialOutput: r.log.some(l => l.text.startsWith('tick')) };
  r = await sim.run({ files: { 'design.v': good, 'tb.v': tb }, top: 'tb' });
  out.afterStop = text(r).match(/SUMMARY .*/)?.[0];

  t = performance.now();
  r = await sim.run({ files: { 'speed.v': 'module speed; integer i; initial begin for (i = 0; i < 3000; i = i + 1) #1 $display("line %0d", i); $finish; end endmodule' } });
  out.throughput = { lines: r.log.length, ms: Math.round(performance.now() - t), simMs: r.ms };

  t = performance.now();
  r = await sim.run({ files: { 'spam.v': 'module spam; initial forever begin #1 $display("spam spam spam spam spam spam"); end endmodule' } });
  out.outputCap = { status: r.status, truncated: r.truncated, lines: r.log.length,
    last: r.log.at(-1)?.text, ms: Math.round(performance.now() - t) };
  return out;
};
</script>`;

const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path === '/test.html') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(page); }
  const file = normalize(join(root, path));
  if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'content-length': body.length });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
}).listen(0);
const port = server.address().port;

const which = process.argv[2] ?? 'chrome';
const browser = which === 'firefox' ? await firefox.launch() : await chromium.launch({ channel: 'chrome' });
const tab = await browser.newPage();
const errors = [];
tab.on('pageerror', e => errors.push(String(e)));
tab.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await tab.goto(`http://localhost:${port}/test.html`);
await tab.waitForFunction(() => window.runTests);
const result = await tab.evaluate(() => window.runTests());
console.log(`browser: ${which} ${browser.version()}`);
console.log(JSON.stringify(result, null, 2));
if (errors.length) console.log('page errors:', errors);
await browser.close();
server.close();

const checks = [
  ['init reports download progress', result.progress.phases.includes('download') && result.progress.phases.includes('ready')],
  ['correct counter passes', result.correct.summary === 'SUMMARY 6/6' && result.correct.ok],
  ['VCD returned', result.correct.vcd?.[0]?.[2] === true],
  ['bug shows expected/got', /FAIL expected=\d+ got=\d+/.test(result.bug.firstFail ?? '')],
  ['syntax error stops at compile with a line number', result.syntax.stage === 'compile' && /design\.v:\d+/.test(result.syntax.first ?? '')],
  ['forever loop times out', result.timeout.status === 'timeout' && result.timeout.ms < 3000],
  ['next run works after timeout', result.afterTimeout.summary === 'SUMMARY 6/6'],
  ['stop ends the run and keeps partial output', result.stop.status === 'stopped' && result.stop.sawPartialOutput],
  ['next run works after stop', result.afterStop === 'SUMMARY 6/6'],
  ['output capped without waiting for timeout', result.outputCap.truncated && result.outputCap.status === 'output-limit' && result.outputCap.ms < 5000],
];
let failed = 0;
for (const [name, ok] of checks) { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); if (!ok) failed++; }
process.exit(failed ? 1 : 0);
