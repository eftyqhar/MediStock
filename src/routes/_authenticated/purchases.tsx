import { useRef, useState, type FormEvent } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { FileText, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { MedicinePicker } from "@/components/medicine-picker";
import { EmptyRow, Field, PageHeader, Panel, Pill } from "@/components/page";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { must, useAction } from "@/hooks/use-action";
import { offlineDb as supabase } from "@/lib/offline-db";
import { fmtDateTime, money, num } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { purchasesQuery, suppliersQuery } from "@/lib/queries";
import { MANAGERS, requireRole } from "@/lib/roles";

export const Route = createFileRoute("/_authenticated/purchases")({
  head: () => pageHead("Purchases", "Purchase orders and invoices, with batch-wise stock entry."),
  beforeLoad: ({ context }) => requireRole(context.role, MANAGERS),
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(purchasesQuery()),
      context.queryClient.ensureQueryData(suppliersQuery()),
    ]);
  },
  component: Purchases,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

type Row = { key: number; medicine: { id: string; name: string } | null; batch: string; expiry: string; qty: string; cost: string };
type Draft = { supplierId: string; rows: Row[]; paid: string; receive: boolean; notes: string };

function Purchases() {
  const { data: purchases } = useSuspenseQuery(purchasesQuery());
  const { data: suppliers } = useSuspenseQuery(suppliersQuery());
  const { run, busy } = useAction();
  const nextKey = useRef(1);
  const newRow = (): Row => ({ key: nextKey.current++, medicine: null, batch: "", expiry: "", qty: "", cost: "" });
  const [draft, setDraft] = useState<Draft | null>(null);

  const setRow = (key: number, patch: Partial<Row>) =>
    setDraft((d) => (d ? { ...d, rows: d.rows.map((r) => (r.key === key ? { ...r, ...patch } : r)) } : d));
  const total = (draft?.rows ?? []).reduce((sum, r) => sum + num(r.qty) * num(r.cost), 0);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!draft) return;
    if (!draft.supplierId) {
      toast.error("Choose a supplier");
      return;
    }
    const items: Array<{
      medicine_id: string;
      batch_number: string;
      expiry_date: string;
      quantity: number;
      unit_cost: number;
    }> = [];
    for (const r of draft.rows) {
      if (!r.medicine || !r.batch.trim() || !r.expiry || num(r.qty) < 1) {
        toast.error("Every line needs a medicine, batch number, expiry date and quantity");
        return;
      }
      items.push({
        medicine_id: r.medicine.id,
        batch_number: r.batch.trim().slice(0, 60),
        expiry_date: r.expiry,
        quantity: Math.floor(num(r.qty)),
        unit_cost: num(r.cost),
      });
    }
    const done = await run(
      async () => {
        must(
          await supabase.rpc("create_purchase", {
            _supplier_id: draft.supplierId,
            _items: items,
            _paid: num(draft.paid),
            _receive: draft.receive,
            _notes: draft.notes.trim().slice(0, 300),
          }),
        );
      },
      draft.receive ? "Purchase saved and stock added" : "Purchase order created",
    );
    if (done) setDraft(null);
  }

  return (
    <div>
      <PageHeader title="Purchases" description="Order from suppliers and add the stock batch by batch.">
        <Button onClick={() => setDraft({ supplierId: "", rows: [newRow()], paid: "", receive: true, notes: "" })}>
          <Plus className="size-4" /> New Purchase
        </Button>
      </PageHeader>
      <Panel>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Purchase</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Supplier</TableHead>
              <TableHead>Created by</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="text-right">Returned</TableHead>
              <TableHead className="w-28" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {purchases.length === 0 && <EmptyRow colSpan={8}>No purchases yet.</EmptyRow>}
            {purchases.map((p) => (
              <TableRow key={p.id}>
                <TableCell className="font-semibold">#{p.invoice_no}</TableCell>
                <TableCell className="whitespace-nowrap">{fmtDateTime(p.created_at)}</TableCell>
                <TableCell>{p.suppliers?.name}</TableCell>
                <TableCell>{p.created_by_name || "—"}</TableCell>
                <TableCell>
                  {p.status === "received" ? <Pill tone="success">Received</Pill> : <Pill tone="warning">Ordered</Pill>}
                </TableCell>
                <TableCell className="text-right font-semibold">{money(p.total)}</TableCell>
                <TableCell className="text-right">{p.returned_total > 0 ? money(p.returned_total) : "—"}</TableCell>
                <TableCell className="text-right">
                  <Button asChild variant="ghost" size="sm">
                    <Link to="/purchase-invoices/$purchaseId" params={{ purchaseId: p.id }}>
                      <FileText className="size-4" /> Open
                    </Link>
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Panel>

      <Dialog open={draft !== null} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>New purchase</DialogTitle>
            <DialogDescription>Each line becomes its own batch in stock when the purchase is received.</DialogDescription>
          </DialogHeader>
          {draft && (
            <form onSubmit={save} className="grid gap-4">
              <Field label="Supplier">
                <Select value={draft.supplierId} onValueChange={(v) => setDraft({ ...draft, supplierId: v })}>
                  <SelectTrigger aria-label="Supplier" className="max-w-sm">
                    <SelectValue placeholder={suppliers.length ? "Choose supplier" : "Add a supplier first"} />
                  </SelectTrigger>
                  <SelectContent>
                    {suppliers.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>

              <div className="grid gap-3">
                {draft.rows.map((r, i) => (
                  <div key={r.key} className="grid gap-2 rounded-xl border p-3 md:grid-cols-[minmax(0,2fr)_1fr_1fr_90px_110px_auto] md:items-end">
                    <Field label={`Medicine ${i + 1}`}>
                      <MedicinePicker
                        value={r.medicine}
                        onSelect={(m) => setRow(r.key, { medicine: { id: m.id, name: m.name }, cost: r.cost || String(m.purchase_price) })}
                      />
                    </Field>
                    <Field label="Batch no." htmlFor={`pr-batch-${r.key}`}>
                      <Input id={`pr-batch-${r.key}`} value={r.batch} onChange={(e) => setRow(r.key, { batch: e.target.value })} />
                    </Field>
                    <Field label="Expiry" htmlFor={`pr-exp-${r.key}`}>
                      <Input id={`pr-exp-${r.key}`} type="date" value={r.expiry} onChange={(e) => setRow(r.key, { expiry: e.target.value })} />
                    </Field>
                    <Field label="Qty" htmlFor={`pr-qty-${r.key}`}>
                      <Input id={`pr-qty-${r.key}`} type="number" min={1} value={r.qty} onChange={(e) => setRow(r.key, { qty: e.target.value })} />
                    </Field>
                    <Field label="Unit cost" htmlFor={`pr-cost-${r.key}`}>
                      <Input id={`pr-cost-${r.key}`} type="number" min={0} step="0.01" value={r.cost} onChange={(e) => setRow(r.key, { cost: e.target.value })} />
                    </Field>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove line ${i + 1}`}
                      disabled={draft.rows.length === 1}
                      onClick={() => setDraft({ ...draft, rows: draft.rows.filter((x) => x.key !== r.key) })}
                    >
                      <Trash2 className="size-4 text-destructive" />
                    </Button>
                  </div>
                ))}
                <Button type="button" variant="outline" className="justify-self-start" onClick={() => setDraft({ ...draft, rows: [...draft.rows, newRow()] })}>
                  <Plus className="size-4" /> Add line
                </Button>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Paid now (৳)" htmlFor="pr-paid">
                  <Input id="pr-paid" type="number" min={0} step="0.01" value={draft.paid} onChange={(e) => setDraft({ ...draft, paid: e.target.value })} />
                </Field>
                <Field label="Notes" htmlFor="pr-notes" className="sm:col-span-2">
                  <Input id="pr-notes" value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} />
                </Field>
              </div>
              <div className="flex items-center gap-2">
                <Checkbox id="pr-receive" checked={draft.receive} onCheckedChange={(c) => setDraft({ ...draft, receive: c === true })} />
                <Label htmlFor="pr-receive">Goods received — add to stock now</Label>
              </div>
              <DialogFooter className="items-center gap-4">
                <div className="mr-auto text-lg font-extrabold">Total {money(total)}</div>
                <Button type="submit" disabled={busy}>
                  {draft.receive ? "Save purchase" : "Create purchase order"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
