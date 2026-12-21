// Problem format: see ../index.js.
export default {
  id: 'decoder-2to4',
  title: '2-to-4 decoder with enable',
  difficulty: 'Easy',
  topic: 'Combinational logic',
  summary: 'One-hot output from a 2-bit input, gated by enable.',
  module: 'decoder2to4',
  ports: ['en', 'a', 'y'],
  output: 'y',
  statement: `
<p>Design a <strong>2-to-4 decoder</strong> named <code>decoder2to4</code>. When <code>en</code> is 1, exactly one bit of <code>y</code> is 1: bit number <code>a</code>. When <code>en</code> is 0, every bit of <code>y</code> is 0.</p>
<h2>Ports</h2>
<table>
  <thead><tr><th>Port</th><th>Direction</th><th>Width</th><th>Meaning</th></tr></thead>
  <tbody>
    <tr><td><code>en</code></td><td>input</td><td>1</td><td>Enable</td></tr>
    <tr><td><code>a</code></td><td>input</td><td>2</td><td>Which output to set</td></tr>
    <tr><td><code>y</code></td><td>output</td><td>4</td><td>One-hot output</td></tr>
  </tbody>
</table>
<h2>Truth table</h2>
<table class="wave">
  <thead><tr><th><code>en</code></th><th><code>a</code></th><th><code>y</code></th></tr></thead>
  <tbody>
    <tr><td>0</td><td>xx</td><td>0000</td></tr>
    <tr><td>1</td><td>00</td><td>0001</td></tr>
    <tr><td>1</td><td>01</td><td>0010</td></tr>
    <tr><td>1</td><td>10</td><td>0100</td></tr>
    <tr><td>1</td><td>11</td><td>1000</td></tr>
  </tbody>
</table>
<details class="hint"><summary>Hint</summary>
<p>A <code>case</code> on <code>a</code> inside <code>always @(*)</code> works; so does a shift: <code>4'b0001 &lt;&lt; a</code>. In an <code>always</code> block, give <code>y</code> a value on every path, or you'll infer a latch.</p>
</details>`,
  starter: `// 2-to-4 decoder with enable: y[a] = 1 when en = 1; y = 0 when en = 0
module decoder2to4 (
  input  wire       en,
  input  wire [1:0] a,
  output reg  [3:0] y    // with assign instead of always, change reg to wire
);

  // Your code here

endmodule
`,
  top: 'tb',
  testbench: `module tb;
  reg en;
  reg [1:0] a;
  wire [3:0] y;
  integer i, passed = 0, total = 0;
  reg [3:0] expected;

  decoder2to4 dut (.en(en), .a(a), .y(y));

  initial begin
    $dumpfile("waves.vcd");
    $dumpvars(0, tb);
    for (i = 0; i < 8; i = i + 1) begin
      {en, a} = i[2:0];
      #1;
      expected = en ? (4'b0001 << a) : 4'b0000;
      total = total + 1;
      if (y === expected) begin
        passed = passed + 1;
        $display("TEST %0d PASS | en=%b a=%b", total, en, a);
      end else
        $display("TEST %0d FAIL expected=%b got=%b | en=%b a=%b", total, expected, y, en, a);
    end
    $display("SUMMARY %0d/%0d", passed, total);
    $finish;
  end
endmodule
`,
};
