import { describe, expect, it } from "vitest";
import { cartTotals, lineTotal, type CartLine } from "@/lib/cart";

const line = (price: number, quantity: number, discount = 0): CartLine => ({
  medicineId: "m",
  name: "Test",
  price,
  quantity,
  discount,
  stock: 100,
});

describe("cart totals", () => {
  it("multiplies price by quantity and subtracts the line discount", () => {
    expect(lineTotal(line(10, 2, 1))).toBe(19);
  });

  it("adds the lines and subtracts the invoice discount", () => {
    expect(cartTotals([line(10, 2, 1), line(5, 3)], 4)).toEqual({
      subtotal: 34,
      discount: 4,
      total: 30,
    });
  });

  it("never lets a discount push the total below zero", () => {
    expect(cartTotals([line(10, 1)], 50).total).toBe(0);
    expect(lineTotal(line(10, 1, 50))).toBe(0);
  });
});
