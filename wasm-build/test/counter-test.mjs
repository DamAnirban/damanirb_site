// Node test for the WASM simulator: compiles and runs a 4-bit counter with a
// grading testbench. Usage: node counter-test.mjs <dir with ivlpp/ivl/vvp .mjs+.wasm> [suffix]
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runPipeline } from '../../public/practice/sim/pipeline.js';

const dir = resolve(process.argv[2] ?? 'out');
const suffix = process.argv[3] ?? '';
async function factory(name) {
  const wasmBinary = readFileSync(`${dir}/${name}${suffix}.wasm`);
  const mod = await WebAssembly.compile(wasmBinary);
  const create = (await import(pathToFileURL(`${dir}/${name}${suffix}.mjs`))).default;
  return opts => create({ ...opts, instantiateWasm: (imports, ok) => {
    WebAssembly.instantiate(mod, imports).then(inst => ok(inst, mod)); return {}; } });
}
const factories = { ivlpp: await factory('ivlpp'), ivl: await factory('ivl'), vvp: await factory('vvp') };

const tb = `module tb;
  reg clk = 0, rst = 1, en = 0;
  wire [3:0] q;
  reg  [3:0] model;
  integer pass = 0, n = 0;
  counter dut(.clk(clk), .rst(rst), .en(en), .q(q));
  always #5 clk = ~clk;
  task check; begin
    n = n + 1;
    if (q === model) begin pass = pass + 1; $display("TEST %0d PASS", n); end
    else $display("TEST %0d FAIL expected=%0d got=%0d", n, model, q);
  end endtask
  initial begin
    $dumpfile("dump.vcd"); $dumpvars(0, tb);
    @(negedge clk); model = 0; check;                       // reset
    rst = 0; en = 1;
    repeat (5) begin @(negedge clk); model = model + 1; check; end
    en = 0; @(negedge clk); check;                          // hold
    en = 1; repeat (12) @(negedge clk); model = model + 12; check;  // wraps past 15
    rst = 1; @(negedge clk); model = 0; check;              // sync reset
    $display("SUMMARY %0d/%0d", pass, n);
    $finish;
  end
endmodule
`;
const good = `module counter(input clk, input rst, input en, output reg [3:0] q);
  always @(posedge clk)
    if (rst) q <= 4'd0;
    else if (en) q <= q + 4'd1;
endmodule
`;
const offByOne = good.replace("q <= 4'd0;", "q <= 4'd1;");
const syntaxErr = good.replace("q <= q + 4'd1;", "q <= q + 4'd1");

let failures = 0;
const expect = (name, cond, detail) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${cond ? '' : '\n     ' + detail}`);
  if (!cond) failures++;
};
const text = r => r.log.map(l => l.text).join('\n');

let t = performance.now();
let r = await runPipeline(factories, { files: { 'design.v': good, 'tb.v': tb }, top: 'tb' });
const ms = (performance.now() - t).toFixed(0);
expect('correct counter: all PASS', r.stage === 'simulate' && /SUMMARY 9\/9/.test(text(r)), text(r));
expect('VCD returned', r.vcd?.length === 1 && r.vcd[0].data.includes('$enddefinitions'), JSON.stringify(r.vcd?.map(v => v.name)));
console.log(`     (compile+sim ${ms} ms)`);

r = await runPipeline(factories, { files: { 'design.v': offByOne, 'tb.v': tb }, top: 'tb' });
expect('off-by-one: failures with expected/got', /FAIL expected=0 got=1/.test(text(r)) && !/SUMMARY 9\/9/.test(text(r)), text(r));

r = await runPipeline(factories, { files: { 'design.v': syntaxErr, 'tb.v': tb }, top: 'tb' });
expect('syntax error: compile stage, file:line reported', r.stage === 'compile' && r.exitCode !== 0 && /design\.v:\d+/.test(text(r)), text(r));
console.log('     ' + text(r).split('\n').slice(0, 2).join('\n     '));

r = await runPipeline(factories, { files: { 'design.v': good, 'tb.v': tb }, top: 'tb' });
expect('repeat run works (fresh instances)', /SUMMARY 9\/9/.test(text(r)), text(r));

process.exit(failures ? 1 : 0);
