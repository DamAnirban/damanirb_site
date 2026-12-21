// Checks every practice problem's testbench: the reference solution in
// solutions/<id>.v must pass every test, and each listed mutant (a typical
// student mistake) must fail the tests named for it.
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
};

const grade = log => {
  const tests = [...log.matchAll(/^TEST (\d+) (PASS|FAIL)/gm)].map(m => [Number(m[1]), m[2]]);
  return { tests, summary: log.match(/^SUMMARY (\d+)\/(\d+)/m) };
};
let failures = 0;
const expect = (name, ok, detail) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`); if (!ok) { failures++; console.log('     ' + detail); } };

for (const id of Object.keys(MUTANTS)) {
  const problem = (await import(new URL(`problems/${id}.js`, P))).default;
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
  for (const [name, mutate, failing] of MUTANTS[id]) {
    const src = mutate(reference);
    if (src === reference) { expect(`${id}: mutant "${name}" applies`, false, 'replacement did not match'); continue; }
    ({ text } = await run(src));
    const failed = grade(text).tests.filter(t => t[1] === 'FAIL').map(t => t[0]);
    expect(`${id}: mutant "${name}" fails tests ${failing}`, JSON.stringify(failed) === JSON.stringify(failing), `failed: ${failed}\n${text}`);
  }
}
process.exit(failures ? 1 : 0);
