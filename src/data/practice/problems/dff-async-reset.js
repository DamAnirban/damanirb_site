// Problem format: see ../index.js.
export default {
  id: 'dff-async-reset',
  title: 'D flip-flop with async reset',
  difficulty: 'Easy',
  topic: 'Sequential logic',
  summary: 'Active-low asynchronous reset, captures d on the rising edge.',
  module: 'dff',
  ports: ['clk', 'rst_n', 'd', 'q'],
  output: 'q',
  statement: `
<p>Design a <strong>D flip-flop</strong> named <code>dff</code> with an <strong>asynchronous, active-low reset</strong>:</p>
<ul>
  <li>Whenever <code>rst_n</code> is 0, <code>q</code> is 0. The reset acts <strong>immediately</strong>, without waiting for a clock edge.</li>
  <li>Otherwise, on each rising edge of <code>clk</code>, <code>q</code> takes the value of <code>d</code>.</li>
  <li>Between clock edges, <code>q</code> holds its value, whatever <code>d</code> does.</li>
</ul>
<p>Compare it with the 4-bit counter, whose reset is synchronous. Knowing which one a design needs, and how each is written, is a common interview question.</p>
<h3>Ports</h3>
<table>
  <thead><tr><th>Port</th><th>Direction</th><th>Width</th><th>Meaning</th></tr></thead>
  <tbody>
    <tr><td><code>clk</code></td><td>input</td><td>1</td><td>Clock</td></tr>
    <tr><td><code>rst_n</code></td><td>input</td><td>1</td><td>Asynchronous reset, active-low</td></tr>
    <tr><td><code>d</code></td><td>input</td><td>1</td><td>Data in</td></tr>
    <tr><td><code>q</code></td><td>output</td><td>1</td><td>Data out</td></tr>
  </tbody>
</table>
<details class="hint"><summary>Hint</summary>
<p>An asynchronous reset belongs in the sensitivity list: <code>always @(posedge clk or negedge rst_n)</code>. Then check <code>!rst_n</code> first inside the block.</p>
</details>`,
  starter: `// D flip-flop with asynchronous active-low reset
module dff (
  input  wire clk,
  input  wire rst_n,   // asynchronous, active-low
  input  wire d,
  output reg  q
);

  // Your code here

endmodule
`,
  top: 'tb',
  testbench: `module tb;
  reg clk = 0, rst_n = 1, d = 0;
  wire q;
  integer passed = 0, total = 0;

  dff dut (.clk(clk), .rst_n(rst_n), .d(d), .q(q));

  always #5 clk = ~clk;   // rising edges at 5, 15, 25, ...

  task automatic check(input integer id, input expected, input string what);
    total = total + 1;
    if (q === expected) begin
      passed = passed + 1;
      $display("TEST %0d PASS | %s", id, what);
    end else
      $display("TEST %0d FAIL expected=%b got=%b | %s", id, expected, q, what);
  endtask

  initial begin
    $dumpfile("waves.vcd");
    $dumpvars(0, tb);

    // Before any clock edge: assert reset at t=2, check at t=3.
    d = 1;
    #2 rst_n = 0;
    #1                           check(1, 0, "reset clears q before any clock edge (asynchronous)");
    @(negedge clk);              check(2, 0, "q stays 0 through a clock edge while rst_n = 0");
    rst_n = 1; d = 1;
    @(negedge clk);              check(3, 1, "q takes d = 1 on the rising edge");
    d = 0;
    #2                           check(4, 1, "q holds between clock edges when d changes");
    @(negedge clk);              check(5, 0, "q takes d = 0 on the next rising edge");
    d = 1;
    @(negedge clk);              // q = 1
    #2 rst_n = 0;                // between clock edges
    #1                           check(6, 0, "reset acts mid-cycle, without a clock edge");
    @(negedge clk);
    rst_n = 1; d = 1;
    #2                           check(7, 0, "after reset is released, q waits for a clock edge");
    @(negedge clk);              check(8, 1, "then q captures d on the rising edge");

    $display("SUMMARY %0d/%0d", passed, total);
    $finish;
  end
endmodule
`,
};
