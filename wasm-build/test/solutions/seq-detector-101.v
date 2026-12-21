module seq_detector (input wire clk, input wire rst, input wire in, output reg det);
  localparam S0 = 2'd0, S1 = 2'd1, S10 = 2'd2, S101 = 2'd3;
  reg [1:0] state, next;
  always @(*) begin
    case (state)
      S0:      next = in ? S1   : S0;
      S1:      next = in ? S1   : S10;
      S10:     next = in ? S101 : S0;
      S101:    next = in ? S1   : S10;
      default: next = S0;
    endcase
  end
  always @(posedge clk) begin
    if (rst) state <= S0;
    else     state <= next;
  end
  always @(*) det = (state == S101);
endmodule
