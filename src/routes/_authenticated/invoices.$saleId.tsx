import { Link, createFileRoute, notFound } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ArrowLeft, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { fmtDateTime, money } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { saleQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/invoices/$saleId")({
  head: () => pageHead("Invoice", "Printable sales invoice."),
  loader: async ({ context, params }) => {
    if (!/^[0-9a-f-]{36}$/i.test(params.saleId)) throw notFound();
    const sale = await context.queryClient.ensureQueryData(saleQuery(params.saleId));
    if (!sale) throw notFound();
  },
  component: Invoice,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function Invoice() {
  const { saleId } = Route.useParams();
  const { data: sale } = useSuspenseQuery(saleQuery(saleId));
  if (!sale) return <RouteNotFound />;

  // One medicine can be taken from several batches: show it as one line.
  const lines = new Map<string, { name: string; batches: string[]; quantity: number; price: number; discount: number }>();
  for (const it of sale.sale_items) {
    const line = lines.get(it.medicine_id) ?? {
      name: it.medicines?.name ?? "Medicine",
      batches: [],
      quantity: 0,
      price: it.unit_price,
      discount: 0,
    };
    line.quantity += it.quantity;
    line.discount += it.discount;
    if (it.batches?.batch_number) line.batches.push(it.batches.batch_number);
    lines.set(it.medicine_id, line);
  }

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex items-center justify-between gap-2 print:hidden">
        <Button asChild variant="ghost">
          <Link to="/sales">
            <ArrowLeft className="size-4" /> All sales
          </Link>
        </Button>
        <div className="flex gap-2">
          <Button asChild variant="outline">
            <Link to="/pos">New Sale</Link>
          </Button>
          <Button onClick={() => window.print()}>
            <Printer className="size-4" /> Print Invoice
          </Button>
        </div>
      </div>

      <div className="rounded-2xl border bg-card p-8 shadow-card print:rounded-none print:border-0 print:p-0 print:shadow-none">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-5">
          <div>
            <div className="text-2xl font-extrabold">
              Medi<span className="text-success">Stock</span>
            </div>
            <div className="text-sm text-muted-foreground">Pharmacy sales invoice</div>
          </div>
          <div className="text-right text-sm">
            <div className="text-lg font-bold">Invoice #{sale.invoice_no}</div>
            <div className="text-muted-foreground">{fmtDateTime(sale.created_at)}</div>
            <div className="text-muted-foreground">Served by {sale.created_by_name || "Staff"}</div>
          </div>
        </div>

        <div className="py-4 text-sm">
          <div className="text-muted-foreground">Billed to</div>
          <div className="font-semibold">{sale.customers?.name ?? "Walk-in Customer"}</div>
          {sale.customers?.phone && <div>{sale.customers.phone}</div>}
          {sale.customers?.address && <div>{sale.customers.address}</div>}
        </div>

        <table className="w-full text-sm">
          <thead className="border-y bg-muted/60 text-left text-xs font-semibold text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Medicine</th>
              <th className="px-3 py-2 text-right">Qty</th>
              <th className="px-3 py-2 text-right">Price</th>
              <th className="px-3 py-2 text-right">Discount</th>
              <th className="px-3 py-2 text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {[...lines.entries()].map(([id, l]) => (
              <tr key={id} className="border-b">
                <td className="px-3 py-2">
                  <div className="font-medium">{l.name}</div>
                  {l.batches.length > 0 && (
                    <div className="text-xs text-muted-foreground">Batch {l.batches.join(", ")}</div>
                  )}
                </td>
                <td className="px-3 py-2 text-right">{l.quantity}</td>
                <td className="px-3 py-2 text-right">{money(l.price)}</td>
                <td className="px-3 py-2 text-right">{l.discount ? money(l.discount) : "—"}</td>
                <td className="px-3 py-2 text-right font-semibold">{money(l.price * l.quantity - l.discount)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <dl className="ml-auto mt-5 grid w-full max-w-xs gap-1 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Subtotal</dt>
            <dd>{money(sale.subtotal)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Discount</dt>
            <dd>- {money(sale.discount)}</dd>
          </div>
          <div className="flex justify-between border-t pt-2 text-lg font-extrabold">
            <dt>Total</dt>
            <dd>{money(sale.total)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Paid</dt>
            <dd>{money(sale.paid)}</dd>
          </div>
          <div className="flex justify-between font-semibold">
            <dt>Due</dt>
            <dd>{money(sale.total - sale.paid)}</dd>
          </div>
        </dl>
        <p className="mt-8 text-center text-xs text-muted-foreground">Thank you. Get well soon!</p>
      </div>
    </div>
  );
}
