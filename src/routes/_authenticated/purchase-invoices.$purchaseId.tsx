import { useState, type FormEvent } from "react";
import { Link, createFileRoute, notFound } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ArrowLeft, PackageCheck, Printer, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, Pill } from "@/components/page";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { must, useAction } from "@/hooks/use-action";
import { offlineDb as supabase } from "@/lib/offline-db";
import { fmtDate, fmtDateTime, money, num } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { purchaseQuery } from "@/lib/queries";
import { MANAGERS, requireRole } from "@/lib/roles";

export const Route = createFileRoute("/_authenticated/purchase-invoices/$purchaseId")({
  head: () => pageHead("Purchase invoice", "Purchase invoice with batches, receiving and returns."),
  beforeLoad: ({ context }) => requireRole(context.role, MANAGERS),
  loader: async ({ context, params }) => {
    if (!/^[0-9a-f-]{36}$/i.test(params.purchaseId)) throw notFound();
    const purchase = await context.queryClient.ensureQueryData(purchaseQuery(params.purchaseId));
    if (!purchase) throw notFound();
  },
  component: PurchaseInvoice,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

type Returning = { id: string; name: string; max: number; qty: string; reason: string };

function PurchaseInvoice() {
  const { purchaseId } = Route.useParams();
  const { data: p } = useSuspenseQuery(purchaseQuery(purchaseId));
  const { run, busy } = useAction();
  const [returning, setReturning] = useState<Returning | null>(null);
  if (!p) return <RouteNotFound />;
  const received = p.status === "received";

  async function saveReturn(e: FormEvent) {
    e.preventDefault();
    if (!returning) return;
    const qty = Math.floor(num(returning.qty));
    if (qty < 1 || qty > returning.max) {
      toast.error(`Enter a quantity from 1 to ${returning.max}`);
      return;
    }
    const done = await run(async () => {
      must(await supabase.rpc("return_purchase_item", { _item_id: returning.id, _qty: qty, _reason: returning.reason.trim().slice(0, 200) }));
    }, "Return saved and stock reduced");
    if (done) setReturning(null);
  }

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Button asChild variant="ghost">
          <Link to="/purchases">
            <ArrowLeft className="size-4" /> All purchases
          </Link>
        </Button>
        <div className="flex gap-2">
          {!received && (
            <Button
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  must(await supabase.rpc("receive_purchase", { _purchase_id: p.id }));
                }, "Purchase received and stock added")
              }
            >
              <PackageCheck className="size-4" /> Receive into stock
            </Button>
          )}
          <Button variant="outline" onClick={() => window.print()}>
            <Printer className="size-4" /> Print
          </Button>
        </div>
      </div>

      <div className="rounded-2xl border bg-card p-8 shadow-card print:rounded-none print:border-0 print:p-0 print:shadow-none">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-5">
          <div>
            <div className="text-2xl font-extrabold">
              Medi<span className="text-success">Stock</span>
            </div>
            <div className="text-sm text-muted-foreground">{received ? "Purchase invoice" : "Purchase order"}</div>
          </div>
          <div className="text-right text-sm">
            <div className="text-lg font-bold">Purchase #{p.invoice_no}</div>
            <div className="text-muted-foreground">{fmtDateTime(p.created_at)}</div>
            <div className="mt-1">{received ? <Pill tone="success">Received</Pill> : <Pill tone="warning">Ordered</Pill>}</div>
          </div>
        </div>
        <div className="py-4 text-sm">
          <div className="text-muted-foreground">Supplier</div>
          <div className="font-semibold">{p.suppliers?.name}</div>
          {p.suppliers?.phone && <div>{p.suppliers.phone}</div>}
          {p.suppliers?.address && <div>{p.suppliers.address}</div>}
          {p.notes && <div className="mt-2 text-muted-foreground">Note: {p.notes}</div>}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-y bg-muted/60 text-left text-xs font-semibold text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Medicine</th>
                <th className="px-3 py-2">Batch</th>
                <th className="px-3 py-2">Expiry</th>
                <th className="px-3 py-2 text-right">Qty</th>
                <th className="px-3 py-2 text-right">Returned</th>
                <th className="px-3 py-2 text-right">Unit cost</th>
                <th className="px-3 py-2 text-right">Total</th>
                <th className="px-3 py-2 print:hidden" />
              </tr>
            </thead>
            <tbody>
              {p.purchase_items.map((it) => {
                const left = it.quantity - it.returned_qty;
                const name = it.medicines?.name ?? "Medicine";
                return (
                  <tr key={it.id} className="border-b">
                    <td className="px-3 py-2 font-medium">{name}</td>
                    <td className="px-3 py-2 font-mono text-xs">{it.batch_number}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{fmtDate(it.expiry_date)}</td>
                    <td className="px-3 py-2 text-right">{it.quantity}</td>
                    <td className="px-3 py-2 text-right">{it.returned_qty || "—"}</td>
                    <td className="px-3 py-2 text-right">{money(it.unit_cost)}</td>
                    <td className="px-3 py-2 text-right font-semibold">{money(it.quantity * it.unit_cost)}</td>
                    <td className="px-3 py-2 text-right print:hidden">
                      {received && left > 0 && (
                        <Button variant="ghost" size="sm" onClick={() => setReturning({ id: it.id, name, max: left, qty: "", reason: "" })}>
                          <Undo2 className="size-4" /> Return
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <dl className="ml-auto mt-5 grid w-full max-w-xs gap-1 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Total</dt>
            <dd>{money(p.total)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Returned</dt>
            <dd>- {money(p.returned_total)}</dd>
          </div>
          <div className="flex justify-between border-t pt-2 text-lg font-extrabold">
            <dt>Net</dt>
            <dd>{money(p.total - p.returned_total)}</dd>
          </div>
        </dl>
      </div>

      <Dialog open={returning !== null} onOpenChange={(o) => !o && setReturning(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Return to supplier</DialogTitle>
            <DialogDescription>
              {returning?.name} · up to {returning?.max} can be returned
            </DialogDescription>
          </DialogHeader>
          {returning && (
            <form onSubmit={saveReturn} className="grid gap-4">
              <Field label="Quantity to return" htmlFor="ret-qty">
                <Input id="ret-qty" type="number" min={1} max={returning.max} value={returning.qty} onChange={(e) => setReturning({ ...returning, qty: e.target.value })} />
              </Field>
              <Field label="Reason" htmlFor="ret-reason">
                <Input id="ret-reason" value={returning.reason} onChange={(e) => setReturning({ ...returning, reason: e.target.value })} />
              </Field>
              <DialogFooter>
                <Button type="submit" disabled={busy}>
                  Save return
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
