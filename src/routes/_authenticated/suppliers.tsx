import { useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Banknote, History, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmDelete } from "@/components/confirm-delete";
import { EmptyRow, PageHeader, Panel, Pill } from "@/components/page";
import { PartyDialog, PaymentDialog, blankParty, type PartyForm } from "@/components/party-dialogs";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { must, useAction } from "@/hooks/use-action";
import { offlineDb as supabase } from "@/lib/offline-db";
import { fmtDateTime, money } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { supplierHistoryQuery, suppliersQuery, type Balance } from "@/lib/queries";
import { MANAGERS, requireRole } from "@/lib/roles";

export const Route = createFileRoute("/_authenticated/suppliers")({
  head: () => pageHead("Suppliers", "Supplier contacts, purchase history, payments and dues."),
  beforeLoad: ({ context }) => requireRole(context.role, MANAGERS),
  loader: ({ context }) => context.queryClient.ensureQueryData(suppliersQuery()),
  component: Suppliers,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function SupplierHistory({ id }: { id: string }) {
  const { data, isPending } = useQuery(supplierHistoryQuery(id));
  if (isPending || !data) return <p className="py-6 text-center text-sm text-muted-foreground">Loading…</p>;
  return (
    <div className="grid gap-5 md:grid-cols-2">
      <div>
        <h3 className="mb-2 text-sm font-bold">Purchases</h3>
        <ul className="divide-y text-sm">
          {data.purchases.length === 0 && <li className="py-3 text-muted-foreground">No purchases yet.</li>}
          {data.purchases.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2 py-2">
              <div>
                <Link to="/purchase-invoices/$purchaseId" params={{ purchaseId: p.id }} className="font-semibold text-primary hover:underline">
                  #{p.invoice_no}
                </Link>
                <div className="text-xs text-muted-foreground">
                  {fmtDateTime(p.created_at)} · {p.status === "received" ? "Received" : "Ordered"}
                </div>
              </div>
              <span className="font-semibold">{money(p.total - p.returned_total)}</span>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <h3 className="mb-2 text-sm font-bold">Payments</h3>
        <ul className="divide-y text-sm">
          {data.payments.length === 0 && <li className="py-3 text-muted-foreground">No payments yet.</li>}
          {data.payments.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2 py-2">
              <div>
                <div>{p.note || "Payment"}</div>
                <div className="text-xs text-muted-foreground">{fmtDateTime(p.created_at)}</div>
              </div>
              <span className="font-semibold text-success">{money(p.amount)}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Suppliers() {
  const { user } = Route.useRouteContext();
  const { data } = useSuspenseQuery(suppliersQuery());
  const { run, busy } = useAction();
  const [form, setForm] = useState<PartyForm | null>(null);
  const [paying, setPaying] = useState<Balance | null>(null);
  const [history, setHistory] = useState<Balance | null>(null);
  const totalDue = data.reduce((sum, s) => sum + Math.max(0, s.due), 0);

  async function save(f: PartyForm) {
    const { id, ...row } = f;
    const done = await run(async () => {
      must(id ? await supabase.from("suppliers").update(row).eq("id", id) : await supabase.from("suppliers").insert(row));
    }, "Supplier saved");
    if (done) setForm(null);
  }

  return (
    <div>
      <PageHeader title="Suppliers" description={`Total due to suppliers: ${money(totalDue)}`}>
        <Button onClick={() => setForm(blankParty)}>
          <Plus className="size-4" /> Add Supplier
        </Button>
      </PageHeader>
      <Panel>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Supplier</TableHead>
              <TableHead>Contact</TableHead>
              <TableHead className="text-right">Purchased</TableHead>
              <TableHead className="text-right">Paid</TableHead>
              <TableHead className="text-right">Due</TableHead>
              <TableHead className="w-56" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.length === 0 && <EmptyRow colSpan={6}>No suppliers yet.</EmptyRow>}
            {data.map((s) => (
              <TableRow key={s.id}>
                <TableCell>
                  <div className="font-semibold">{s.name}</div>
                  <div className="text-xs text-muted-foreground">{s.address || "—"}</div>
                </TableCell>
                <TableCell>
                  <div>{s.contact_person || "—"}</div>
                  <div className="text-xs text-muted-foreground">{[s.phone, s.email].filter(Boolean).join(" · ") || "—"}</div>
                </TableCell>
                <TableCell className="text-right">{money(s.total_purchased)}</TableCell>
                <TableCell className="text-right">{money(s.total_paid)}</TableCell>
                <TableCell className="text-right">
                  <Pill tone={s.due > 0 ? "danger" : "success"}>{money(s.due)}</Pill>
                </TableCell>
                <TableCell className="text-right">
                  <Button variant="ghost" size="sm" onClick={() => setPaying(s)}>
                    <Banknote className="size-4" /> Pay
                  </Button>
                  <Button variant="ghost" size="icon" aria-label={`History of ${s.name}`} onClick={() => setHistory(s)}>
                    <History className="size-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Edit ${s.name}`}
                    onClick={() => setForm({ id: s.id, name: s.name, contact_person: s.contact_person ?? "", phone: s.phone, email: s.email, address: s.address })}
                  >
                    <Pencil className="size-4" />
                  </Button>
                  <ConfirmDelete
                    name={s.name}
                    onConfirm={() =>
                      void run(async () => {
                        must(await supabase.from("suppliers").delete().eq("id", s.id));
                      }, "Supplier deleted")
                    }
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Panel>

      <PartyDialog kind="supplier" form={form} busy={busy} onClose={() => setForm(null)} onSave={(f) => void save(f)} />
      <PaymentDialog
        title="Pay supplier"
        party={paying}
        busy={busy}
        onClose={() => setPaying(null)}
        onPay={(amount, note) => {
          if (!paying) return;
          void run(async () => {
            must(await supabase.from("supplier_payments").insert({ supplier_id: paying.id, amount, note, created_by: user.id }));
          }, "Payment saved").then((done) => done && setPaying(null));
        }}
      />
      <Dialog open={history !== null} onOpenChange={(o) => !o && setHistory(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{history?.name} — history</DialogTitle>
          </DialogHeader>
          {history && <SupplierHistory id={history.id} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
