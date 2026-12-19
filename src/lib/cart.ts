export type CartLine = {
  medicineId: string;
  name: string;
  price: number;
  quantity: number;
  discount: number;
  stock: number;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Line total: price x quantity minus the line discount (never below zero). */
export function lineTotal(line: Pick<CartLine, "price" | "quantity" | "discount">): number {
  const gross = line.price * line.quantity;
  return round2(gross - Math.min(Math.max(line.discount, 0), gross));
}

/** Invoice totals: subtotal of all lines, invoice discount capped at the subtotal. */
export function cartTotals(lines: CartLine[], invoiceDiscount: number) {
  const subtotal = round2(lines.reduce((sum, l) => sum + lineTotal(l), 0));
  const discount = round2(Math.min(Math.max(invoiceDiscount, 0), subtotal));
  return { subtotal, discount, total: round2(subtotal - discount) };
}
