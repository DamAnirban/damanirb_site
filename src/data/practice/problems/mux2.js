// Problem format: see ../index.js.
export default {
  id: 'mux2',
  title: '2:1 multiplexer',
  difficulty: 'Easy',
  topic: 'Combinational logic',
  summary: 'Pick one of two inputs with a select line.',
  module: 'mux2',
  ports: ['a', 'b', 'sel', 'y'],
  output: 'y',
  statement: `
<p>Design a <strong>2:1 multiplexer</strong> named <code>mux2</code>. The output <code>y</code> follows <code>a</code> when <code>sel</code> is 0, and follows <code>b</code> when <code>sel</code> is 1.</p>
<p>This is pure combinational logic: <code>y</code> changes as soon as any input changes, with no clock.</p>
<h2>Ports</h2>
<table>
  <thead><tr><th>Port</th><th>Direction</th><th>Width</th><th>Meaning</th></tr></thead>
  <tbody>
    <tr><td><code>a</code></td><td>input</td><td>1</td><td>Selected when <code>sel</code> = 0</td></tr>
    <tr><td><code>b</code></td><td>input</td><td>1</td><td>Selected when <code>sel</code> = 1</td></tr>
    <tr><td><code>sel</code></td><td>input</td><td>1</td><td>Select</td></tr>
    <tr><td><code>y</code></td><td>output</td><td>1</td><td>Output</td></tr>
  </tbody>
</table>
<h2>Truth table</h2>
<table class="wave">
  <thead><tr><th><code>sel</code></th><th><code>y</code></th></tr></thead>
  <tbody><tr><td>0</td><td><code>a</code></td></tr><tr><td>1</td><td><code>b</code></td></tr></tbody>
</table>
<details class="hint"><summary>Hint</summary>
<p>One line does it: a continuous <code>assign</code> with the conditional operator <code>? :</code>. The testbench tries all 8 input combinations.</p>
</details>`,
  starter: `// 2:1 multiplexer: y = a when sel = 0, y = b when sel = 1
module mux2 (
  input  wire a,
  input  wire b,
  input  wire sel,
  output wire y
);

  // Your code here

endmodule
`,
  top: 'tb',
  testbench: `module tb;
  reg a, b, sel;
  wire y;
  integer i, passed = 0, total = 0;
  reg expected;

  mux2 dut (.a(a), .b(b), .sel(sel), .y(y));

  initial begin
    $dumpfile("waves.vcd");
    $dumpvars(0, tb);
    for (i = 0; i < 8; i = i + 1) begin
      {sel, a, b} = i[2:0];
      #1;
      expected = sel ? b : a;
      total = total + 1;
      if (y === expected) begin
        passed = passed + 1;
        $display("TEST %0d PASS | sel=%b a=%b b=%b", total, sel, a, b);
      end else
        $display("TEST %0d FAIL expected=%b got=%b | sel=%b a=%b b=%b", total, expected, y, sel, a, b);
    end
    $display("SUMMARY %0d/%0d", passed, total);
    $finish;
  end
endmodule
`,
};
