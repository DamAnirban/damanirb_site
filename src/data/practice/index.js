// The Verilog practice problem set: sections in the order they're shown.
// Pages: src/pages/practice/index.astro (overview) and [id].astro (one per problem).
//
// Problem format (one module per file in ./problems/, default export):
//   id          URL slug (/practice/<id>/)
//   title, difficulty ('Easy' | 'Medium' | 'Hard'), topic, summary (one line)
//   module      the module name the student must write
//   ports       its port names (shown in the "couldn't use your module" hint)
//   output      what the testbench compares, shown as "expected <output> = ..."
//   statement   trusted HTML written by us
//   starter     Verilog shown in the editor
//   top         testbench top module
//   testbench   Verilog. It is visible in the page source, which is fine for
//               practice. It prints one line per test:
//                 TEST <n> PASS | <description>
//                 TEST <n> FAIL expected=<v> got=<v> | <description>
//               and ends with: SUMMARY <passed>/<total>
//               Each test should start from a known state (reset), so one bug
//               fails only the tests about it, and edge values (max count, wrap,
//               hold at max) must be checked.
// Reference solutions and mutants: wasm-build/test/solutions/ and problems-test.mjs.
import mux2 from './problems/mux2.js';
import fullAdder from './problems/full-adder.js';
import decoder2to4 from './problems/decoder-2to4.js';
import dffAsyncReset from './problems/dff-async-reset.js';
import counter4bit from './problems/counter-4bit.js';
import seqDetector101 from './problems/seq-detector-101.js';

export const SECTIONS = [
  { title: 'Combinational logic', problems: [mux2, fullAdder, decoder2to4] },
  { title: 'Sequential logic', problems: [dffAsyncReset, counter4bit] },
  { title: 'State machines', problems: [seqDetector101] },
];

export const PROBLEMS = SECTIONS.flatMap(s => s.problems);
