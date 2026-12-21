// Checks every practice problem's testbench (src/data/practice/index.js): the
// reference solution in solutions/<id>.v must pass every test, the starter must
// fail, and each listed mutant (a typical student mistake) must fail exactly the
// tests named for it.
// Usage: node problems-test.mjs
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const P = new URL('../../public/practice/', import.meta.url);
const { runPipeline } = await import(new URL('sim/pipeline.js', P));
const bin = new URL('sim/bin/', P);
const factory = async n => {
  const mod = await WebAssembly.compile(readFileSync(new URL(`${n}-v1.wasm`, bin)));
  const create = (await import(new URL(`${n}-v1.mjs`, bin))).default;
  return o => create({ ...o, instantiateWasm: (i, ok) => { WebAssembly.instantiate(mod, i).then(x => ok(x, mod)); return {}; } });
};
const F = { ivlpp: await factory('ivlpp'), ivl: await factory('ivl'), vvp: await factory('vvp') };

// id -> mutants: [description, (reference) => mutated source, test numbers expected to FAIL]
const MUTANTS = {
  'mux2': [
    ['inputs swapped', s => s.replace('sel ? b : a', 'sel ? a : b'), [2, 3, 6, 7]],
    ['OR instead of mux', s => s.replace('sel ? b : a', 'a | b'), [2, 7]],
    ['ignores a', s => s.replace('sel ? b : a', 'sel & b'), [3, 4]],
  ],
  'full-adder': [
    ['carry ignores cin', s => s.replace('(a & b) | (a & cin) | (b & cin)', 'a & b'), [4, 6]],
    ['sum ignores cin', s => s.replace('a ^ b ^ cin', 'a ^ b'), [2, 4, 6, 8]],
  ],
  'decoder-2to4': [
    ['enable ignored', s => s.replace('if (en) y', 'if (1) y'), [1, 2, 3, 4]],
    ['bit order reversed', s => s.replace("4'b0001 << a", "4'b1000 >> a"), [5, 6, 7, 8]],
  ],
  'dff-async-reset': [
    ['synchronous reset', s => s.replace('always @(posedge clk or negedge rst_n)', 'always @(posedge clk)'), [1, 6]],
    ['no reset', s => s.replace("if (!rst_n) q <= 1'b0;\n    else        q <= d;", 'q <= d;'), [1, 2, 6, 7]],
  ],
  'counter-4bit': [
    ['asynchronous reset', s => s.replace('always @(posedge clk)', 'always @(posedge clk or posedge rst)'), [11]],
    ['enable ignored', s => s.replace('else if (en) q <= q + 4\'d1;', 'else q <= q + 4\'d1;'), [8, 9, 10]],
    ['reset value 1', s => s.replace("q <= 4'd0;", "q <= 4'd1;"), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
    ['enable has priority over reset', s => s.replace(/if \(rst\)\s+q <= 4'd0;\s+else if \(en\) q <= q \+ 4'd1;/, "if (en) q <= q + 4'd1;\n    else if (rst) q <= 4'd0;"), [12]],
    // Student submissions found in testing (2026-12-21):
    ['mod-8: rst || q == 3\'b111 (3-bit constant is 7)', s => s.replace('if (rst)', "if (rst || q == 3'b111)"), [4, 5, 9]],
    ['early wrap: rst || q == 15 ignores en', s => s.replace('if (rst)', "if (rst || q == 4'd15)"), [9]],
    ['3-bit register', s => s.replace('output reg  [3:0] q', 'output reg  [2:0] q'), [4, 5, 9]],
  ],
  'seq-detector-101': [
    ['non-overlapping', s => s.replace('S101:    next = in ? S1   : S10;', 'S101:    next = in ? S1   : S0;'), [3, 6]],
    ['Mealy output (uses in directly)', s => s.replace('det = (state == S101);', 'det = (state == S10) && in;'), [1, 3, 4, 5, 6]],
    ['reset ignored', s => s.replace('if (rst) state <= S0;\n    else     state <= next;', 'state <= next;'), [1, 2, 4, 6, 7, 8]],
  ],
};

const grade = log => {
  const tests = [...log.matchAll(/^TEST (\d+) (PASS|FAIL)/gm)].map(m => [Number(m[1]), m[2]]);
  return { tests, summary: log.match(/^SUMMARY (\d+)\/(\d+)/m) };
};
let failures = 0;
const expect = (name, ok, detail) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); if (!ok) { failures++; console.log('     ' + detail); } };

const { PROBLEMS } = await import(new URL('../../src/data/practice/index.js', import.meta.url));
for (const problem of PROBLEMS) {
  const id = problem.id;
  if (!MUTANTS[id]) { expect(`${id}: has mutants in problems-test.mjs`, false, 'add some'); continue; }
  const reference = readFileSync(new URL(`solutions/${id}.v`, import.meta.url), 'utf8');
  const run = async src => {
    const r = await runPipeline(F, { files: { 'design.v': src, 'tb.v': problem.testbench }, top: problem.top });
    return { r, text: r.log.map(l => l.text).join('\n') };
  };
  let { r, text } = await run(reference);
  const g = grade(text);
  expect(`${id}: reference passes all tests`, g.summary && g.summary[1] === g.summary[2] && g.tests.every(t => t[1] === 'PASS'), text);
  ({ text } = await run(problem.starter));
  expect(`${id}: starter code compiles and fails`, /^SUMMARY 0\//m.test(text) || grade(text).tests.some(t => t[1] === 'FAIL'), text);
  for (const [name, mutate, failing] of MUTANTS[id] ?? []) {
    const src = mutate(reference);
    if (src === reference) { expect(`${id}: mutant "${name}" applies`, false, 'replacement did not match'); continue; }
    ({ text } = await run(src));
    const failed = grade(text).tests.filter(t => t[1] === 'FAIL').map(t => t[0]);
    expect(`${id}: mutant "${name}" fails tests ${failing}`, JSON.stringify(failed) === JSON.stringify(failing), `failed: ${failed}\n${text}`);
  }
}
process.exit(failures ? 1 : 0);
