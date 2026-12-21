// Problem format: see ../index.js.
export default {
  id: 'full-adder',
  title: 'Full adder',
  difficulty: 'Easy',
  topic: 'Combinational logic',
  summary: 'Add three bits: sum and carry out.',
  module: 'full_adder',
  ports: ['a', 'b', 'cin', 'sum', 'cout'],
  output: '{cout, sum}',
  statement: `
<p>Design a <strong>full adder</strong> named <code>full_adder</code>. It adds three 1-bit inputs, <code>a</code>, <code>b</code> and the carry in <code>cin</code>, and produces a 1-bit <code>sum</code> and a carry out <code>cout</code>.</p>
<p>In other words, <code>{cout, sum}</code> is the 2-bit result of <code>a + b + cin</code>. Full adders are the building block of every ripple-carry adder.</p>
<h2>Ports</h2>
<table>
  <thead><tr><th>Port</th><th>Direction</th><th>Width</th><th>Meaning</th></tr></thead>
  <tbody>
    <tr><td><code>a</code>, <code>b</code></td><td>input</td><td>1</td><td>Bits to add</td></tr>
    <tr><td><code>cin</code></td><td>input</td><td>1</td><td>Carry in</td></tr>
    <tr><td><code>sum</code></td><td>output</td><td>1</td><td>Sum bit</td></tr>
    <tr><td><code>cout</code></td><td>output</td><td>1</td><td>Carry out</td></tr>
  </tbody>
</table>
<h2>Examples</h2>
<table class="wave">
  <thead><tr><th><code>a b cin</code></th><th><code>cout sum</code></th></tr></thead>
  <tbody>
    <tr><td>0 0 0</td><td>0 0</td></tr>
    <tr><td>1 0 1</td><td>1 0</td></tr>
    <tr><td>1 1 1</td><td>1 1</td></tr>
  </tbody>
</table>
<details class="hint"><summary>Hint</summary>
<p><code>sum</code> is 1 when an odd number of inputs are 1 (think XOR). <code>cout</code> is 1 when at least two inputs are 1. Or let Verilog add for you: <code>assign {cout, sum} = a + b + cin;</code></p>
</details>`,
  starter: `// Full adder: {cout, sum} = a + b + cin
module full_adder (
  input  wire a,
  input  wire b,
  input  wire cin,
  output wire sum,
  output wire cout
);

  // Your code here

endmodule
`,
  top: 'tb',
  testbench: `module tb;
  reg a, b, cin;
  wire sum, cout;
  integer i, passed = 0, total = 0;
  reg [1:0] expected;

  full_adder dut (.a(a), .b(b), .cin(cin), .sum(sum), .cout(cout));

  initial begin
    $dumpfile("waves.vcd");
    $dumpvars(0, tb);
    for (i = 0; i < 8; i = i + 1) begin
      {a, b, cin} = i[2:0];
      #1;
      expected = a + b + cin;
      total = total + 1;
      if ({cout, sum} === expected) begin
        passed = passed + 1;
        $display("TEST %0d PASS | a=%b b=%b cin=%b", total, a, b, cin);
      end else
        $display("TEST %0d FAIL expected=%b got=%b | a=%b b=%b cin=%b", total, expected, {cout, sum}, a, b, cin);
    end
    $display("SUMMARY %0d/%0d", passed, total);
    $finish;
  end
endmodule
`,
};
