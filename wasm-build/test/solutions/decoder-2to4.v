module decoder2to4 (input wire en, input wire [1:0] a, output reg [3:0] y);
  always @(*) begin
    if (en) y = 4'b0001 << a;
    else    y = 4'b0000;
  end
endmodule
