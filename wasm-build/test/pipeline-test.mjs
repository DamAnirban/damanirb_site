// Node test for the pipeline features the playground uses: several files,
// `include headers, data files for $readmemh, compile-only, errors in any
// file, and choosing the top module.
// Usage: node pipeline-test.mjs
import { readFileSync } from 'node:fs';

const P = new URL('../../public/practice/', import.meta.url);
const { runPipeline } = await import(new URL('sim/pipeline.js', P));
const bin = new URL('sim/bin/', P);
const factory = async n => {
  const mod = await WebAssembly.compile(readFileSync(new URL(`${n}-v1.wasm`, bin)));
  const create = (await import(new URL(`${n}-v1.mjs`, bin))).default;
  return o => create({ ...o, instantiateWasm: (i, ok) => { WebAssembly.instantiate(mod, i).then(x => ok(x, mod)); return {}; } });
};
const F = { ivlpp: await factory('ivlpp'), ivl: await factory('ivl'), vvp: await factory('vvp') };
const text = r => r.log.map(l => l.text).join('\n');
let failures = 0;
const expect = (name, ok, detail) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); if (!ok) { failures++; console.log('     ' + detail); } };

const files = {
  'defs.vh': '`define WIDTH 8\n',
  'mem.hex': '0a\n14\n1e\n',
  'adder.v': '`include "defs.vh"\nmodule adder(input [`WIDTH-1:0] a, b, output [`WIDTH-1:0] y);\n  assign y = a + b;\nendmodule\n',
  'tb.v': `module tb;
  reg [7:0] mem [0:2];
  wire [7:0] y;
  adder u (.a(mem[0]), .b(mem[2]), .y(y));
  initial begin
    $readmemh("mem.hex", mem);
    #1 $display("y=%0d", y);
    $finish;
  end
endmodule
module other; initial $display("other top ran"); endmodule
`,
};

let r = await runPipeline(F, { files, top: 'tb' });
expect('include + readmemh + top: runs and prints y=40', r.stage === 'simulate' && /^y=40$/m.test(text(r)) && !/other top ran/.test(text(r)), text(r));

r = await runPipeline(F, { files });
expect('no top given: every root module runs', /y=40/.test(text(r)) && /other top ran/.test(text(r)), text(r));

r = await runPipeline(F, { files, simulate: false });
expect('compile only: stops after compiling, no simulation output', r.stage === 'compile' && r.exitCode === 0 && r.compiledOnly && !/y=40/.test(text(r)), text(r));

r = await runPipeline(F, { files: { ...files, 'adder.v': files['adder.v'].replace('a + b;', 'a + b') } });
expect('error in a second file names that file and line', r.stage === 'compile' && r.exitCode !== 0 && /^adder\.v:4:/m.test(text(r)), text(r));

r = await runPipeline(F, { files: { ...files, 'adder.v': files['adder.v'].replace('"defs.vh"', '"missing.vh"') } });
expect('missing include is reported', r.exitCode !== 0 && /missing\.vh/.test(text(r)), text(r));

let threw = false;
try { await runPipeline(F, { files: { 'notes.txt': 'hi' } }); } catch { threw = true; }
expect('no .v/.sv file: clear error', threw, 'did not throw');

process.exit(failures ? 1 : 0);
