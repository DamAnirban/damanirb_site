// Practice problem: 4-bit up counter with synchronous active-high reset and enable.
//
// Problem format (one module per problem):
//   id, title, difficulty, topic, statement (trusted HTML written by us),
//   starter (Verilog shown in the editor), top (testbench module),
//   testbench (hidden from the UI; it's visible in the page source, which is
//   fine for practice). The testbench prints one line per test:
//     TEST <n> PASS | <description>
//     TEST <n> FAIL expected=<v> got=<v> | <description>
//   and ends with: SUMMARY <passed>/<total>
export default {
  id: 'counter-4bit',
  title: '4-bit up counter',
  difficulty: 'Easy',
  topic: 'Sequential logic',
  statement: `
<p>Design a <strong>4-bit up counter</strong> named <code>counter</code>. Everything happens on the <strong>rising edge</strong> of <code>clk</code>:</p>
<ul>
  <li>If <code>rst</code> is 1, <code>q</code> becomes 0. The reset is <strong>synchronous</strong> and <strong>active-high</strong>: it only takes effect on a clock edge.</li>
  <li>Otherwise, if <code>en</code> is 1, <code>q</code> goes up by 1. After 15 it wraps back to 0.</li>
  <li>Otherwise <code>q</code> keeps its value.</li>
</ul>
<p>Reset has priority over enable.</p>
<h3>Ports</h3>
<table>
  <thead><tr><th>Port</th><th>Direction</th><th>Width</th><th>Meaning</th></tr></thead>
  <tbody>
    <tr><td><code>clk</code></td><td>input</td><td>1</td><td>Clock</td></tr>
    <tr><td><code>rst</code></td><td>input</td><td>1</td><td>Synchronous reset, active-high</td></tr>
    <tr><td><code>en</code></td><td>input</td><td>1</td><td>Count enable</td></tr>
    <tr><td><code>q</code></td><td>output</td><td>4</td><td>Counter value</td></tr>
  </tbody>
</table>
<h3>Example</h3>
<table class="wave">
  <thead><tr><th>Clock edge</th><td>1</td><td>2</td><td>3</td><td>4</td><td>5</td><td>6</td></tr></thead>
  <tbody>
    <tr><th><code>rst</code></th><td>1</td><td>0</td><td>0</td><td>0</td><td>0</td><td>1</td></tr>
    <tr><th><code>en</code></th><td>0</td><td>1</td><td>1</td><td>0</td><td>1</td><td>1</td></tr>
    <tr><th><code>q</code> after</th><td>0</td><td>1</td><td>2</td><td>2</td><td>3</td><td>0</td></tr>
  </tbody>
</table>
<details class="hint"><summary>Hint</summary>
<p>Use one <code>always @(posedge clk)</code> block with non-blocking assignments (<code>&lt;=</code>). Putting <code>rst</code> in the sensitivity list would make the reset asynchronous, and one test checks for that.</p>
</details>`,
  starter: `// 4-bit up counter: synchronous active-high reset, count enable
module counter (
  input  wire       clk,
  input  wire       rst,   // synchronous, active-high
  input  wire       en,
  output reg  [3:0] q
);

  // Your code here

endmodule
`,
  top: 'tb',
  testbench: `module tb;
  reg clk = 0, rst = 0, en = 0;
  wire [3:0] q;
  integer passed = 0, total = 0;

  counter dut (.clk(clk), .rst(rst), .en(en), .q(q));

  always #5 clk = ~clk;   // rising edges at 5, 15, 25, ...

  task automatic check(input integer id, input [3:0] expected, input string what);
    total = total + 1;
    if (q === expected) begin
      passed = passed + 1;
      $display("TEST %0d PASS | %s", id, what);
    end else
      $display("TEST %0d FAIL expected=%0d got=%0d | %s", id, expected, q, what);
  endtask

  // Each test starts from a fresh reset, so one bug doesn't fail every later test.
  task automatic restart;
    rst = 1; en = 0;
    @(negedge clk);
    rst = 0;
  endtask

  task automatic edges(input integer n);
    repeat (n) @(negedge clk);
  endtask

  initial begin
    $dumpfile("waves.vcd");
    $dumpvars(0, tb);
    // Inputs change on falling edges; q is checked on falling edges.
    @(negedge clk);

    restart;                                     check(1, 0, "reset clears the counter");
    restart; en = 1; edges(1);                   check(2, 1, "counts up on the first enabled clock edge");
    restart; en = 1; edges(5);                   check(3, 5, "keeps counting while en = 1");
    restart; en = 1; edges(10);                  check(4, 10, "counts past 7 (uses all 4 bits)");
    restart; en = 1; edges(15);                  check(5, 15, "reaches 15");
    restart; en = 1; edges(16);                  check(6, 0, "wraps from 15 back to 0");
    restart; en = 1; edges(17);                  check(7, 1, "keeps counting after the wrap");
    restart; en = 1; edges(3); en = 0; edges(3);  check(8, 3, "holds its value while en = 0");
    restart; en = 1; edges(15); en = 0; edges(2); check(9, 15, "holds at 15 while en = 0 (no early wrap)");
    restart; en = 1; edges(2); en = 0; edges(1);
             en = 1; edges(1);                   check(10, 3, "resumes counting when en returns to 1");
    restart; en = 1; edges(2);
    #2 rst = 1;                                  // between clock edges
    #1                                           check(11, 2, "reset waits for the clock edge (synchronous)");
    restart; en = 1; edges(2); rst = 1; edges(1); check(12, 0, "reset wins over enable");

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
