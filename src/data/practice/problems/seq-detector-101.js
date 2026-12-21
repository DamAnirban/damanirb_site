// Problem format: see ../index.js.
export default {
  id: 'seq-detector-101',
  title: '"101" sequence detector',
  difficulty: 'Medium',
  topic: 'State machines',
  summary: 'Moore FSM, overlapping matches, synchronous reset.',
  module: 'seq_detector',
  ports: ['clk', 'rst', 'in', 'det'],
  output: 'det',
  statement: `
<p>Design a <strong>sequence detector</strong> named <code>seq_detector</code> that watches a serial input <code>in</code> for the pattern <strong>1 0 1</strong>.</p>
<ul>
  <li>On each rising edge of <code>clk</code>, the detector samples one bit of <code>in</code>.</li>
  <li><code>det</code> is 1 for one clock cycle right after the edge that samples the final <strong>1</strong> of a <strong>101</strong>, and 0 otherwise. This is a <strong>Moore</strong>-style output: it depends only on the state, not directly on <code>in</code>.</li>
  <li>Matches can <strong>overlap</strong>: the input <code>1 0 1 0 1</code> gives two detections.</li>
  <li><code>rst</code> is a synchronous, active-high reset. It clears any partial match.</li>
</ul>
<h2>Ports</h2>
<table>
  <thead><tr><th>Port</th><th>Direction</th><th>Width</th><th>Meaning</th></tr></thead>
  <tbody>
    <tr><td><code>clk</code></td><td>input</td><td>1</td><td>Clock</td></tr>
    <tr><td><code>rst</code></td><td>input</td><td>1</td><td>Synchronous reset, active-high</td></tr>
    <tr><td><code>in</code></td><td>input</td><td>1</td><td>Serial input</td></tr>
    <tr><td><code>det</code></td><td>output</td><td>1</td><td>1 after a 101 is seen</td></tr>
  </tbody>
</table>
<h2>Example</h2>
<table class="wave">
  <thead><tr><th>Clock edge</th><td>1</td><td>2</td><td>3</td><td>4</td><td>5</td><td>6</td></tr></thead>
  <tbody>
    <tr><th><code>in</code> sampled</th><td>1</td><td>0</td><td>1</td><td>0</td><td>1</td><td>1</td></tr>
    <tr><th><code>det</code> after</th><td>0</td><td>0</td><td>1</td><td>0</td><td>1</td><td>0</td></tr>
  </tbody>
</table>
<details class="hint"><summary>Hint</summary>
<p>Use four states: nothing matched, seen <code>1</code>, seen <code>10</code>, and seen <code>101</code> (where <code>det</code> = 1). For overlap, think about where each state goes next: after <code>101</code>, the last <code>1</code> can start a new match. Keep the next-state logic in <code>always @(*)</code> and the state register in <code>always @(posedge clk)</code>.</p>
</details>`,
  starter: `// "101" sequence detector: Moore output, overlapping, synchronous reset
module seq_detector (
  input  wire clk,
  input  wire rst,   // synchronous, active-high
  input  wire in,
  output reg  det
);

  // Your code here

endmodule
`,
  top: 'tb',
  testbench: `module tb;
  reg clk = 0, rst = 0, in = 0;
  wire det;
  integer passed = 0, total = 0;

  // Reference model: the last three sampled bits since reset.
  reg [2:0] hist;
  integer count;

  seq_detector dut (.clk(clk), .rst(rst), .in(in), .det(det));

  always #5 clk = ~clk;   // rising edges at 5, 15, 25, ...

  task automatic restart;
    rst = 1; in = 0;
    @(negedge clk);
    rst = 0;
    hist = 0; count = 0;
  endtask

  // Feed n bits (most significant first) and check det after every edge.
  // A test passes only if det is right after every bit.
  task automatic stream(input integer id, input [31:0] bits, input integer n, input string what);
    integer k;
    reg expected, failed;
    failed = 0;
    for (k = n - 1; k >= 0; k = k - 1) begin
      in = bits[k];
      @(negedge clk);
      hist = {hist[1:0], bits[k]};
      count = count + 1;
      expected = (count >= 3) && (hist == 3'b101);
      if (!failed && det !== expected) begin
        failed = 1;
        $display("TEST %0d FAIL expected=%b got=%b | %s (after bit %0d)", id, expected, det, what, n - k);
      end
    end
    total = total + 1;
    if (!failed) begin
      passed = passed + 1;
      $display("TEST %0d PASS | %s", id, what);
    end
  endtask

  initial begin
    $dumpfile("waves.vcd");
    $dumpvars(0, tb);
    @(negedge clk);

    restart; stream(1, 'b101, 3,          "detects 101");
    restart; stream(2, 'b11100110, 8,     "no false detection in 11100110");
    restart; stream(3, 'b10101, 5,        "overlapping: 10101 detects twice");
    restart; stream(4, 'b10100, 5,        "det is high for exactly one cycle");
    restart; stream(5, 'b001101, 6,       "finds 101 after other bits (001101)");
    restart; stream(6, 'b110101101, 9,    "longer stream 110101101");

    restart; stream(7, 'b10, 2,           "partial match 10 gives no detection");

    // Test 8: right after 1 0, assert reset while in = 1. Reset wins, so the
    // 1 must not complete a 101.
    rst = 1; in = 1;
    @(negedge clk);
    rst = 0;
    total = total + 1;
    if (det === 1'b0) begin
      passed = passed + 1;
      $display("TEST 8 PASS | reset clears a partial match (1 0, then reset with in = 1)");
    end else
      $display("TEST 8 FAIL expected=0 got=%b | reset clears a partial match (1 0, then reset with in = 1)", det);

    $display("SUMMARY %0d/%0d", passed, total);
    $finish;
  end

  initial begin
    #10000;
    $display("TIMEOUT testbench watchdog");
    $finish;
  end
endmodule
`,
};
