import { useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Banknote, History, Pencil, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { customerHistoryQuery, customersQuery, type Balance } from "@/lib/queries";
import { canManage } from "@/lib/roles";

export const Route = createFileRoute("/_authenticated/customers")({
  head: () => pageHead("Customers", "Customer profiles, purchase history and dues."),
  validateSearch: (s: Record<string, unknown>): { q?: string } => {
    const q = s["q"];
    return typeof q === "string" && q.trim() ? { q: q.trim().slice(0, 100) } : {};
  },
  loaderDeps: ({ search }) => ({ q: search.q ?? "" }),
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(customersQuery(deps.q)),
  component: Customers,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function CustomerHistory({ id }: { id: string }) {
  const { data, isPending } = useQuery(customerHistoryQuery(id));
  if (isPending || !data) return <p className="py-6 text-center text-sm text-muted-foreground">Loading…</p>;
  return (
    <div className="grid gap-5 md:grid-cols-2">
      <div>
        <h3 className="mb-2 text-sm font-bold">Purchases</h3>
        <ul className="divide-y text-sm">
          {data.sales.length === 0 && <li className="py-3 text-muted-foreground">No purchases yet.</li>}
          {data.sales.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-2 py-2">
              <div>
                <Link to="/invoices/$saleId" params={{ saleId: s.id }} className="font-semibold text-primary hover:underline">
                  Invoice #{s.invoice_no}
                </Link>
                <div className="text-xs text-muted-foreground">{fmtDateTime(s.created_at)}</div>
              </div>
              <span className="font-semibold">{money(s.total)}</span>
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

function Customers() {
  const { user, role } = Route.useRouteContext();
  const q = Route.useSearch().q ?? "";
  const navigate = Route.useNavigate();
  const { data } = useSuspenseQuery(customersQuery(q));
  const { run, busy } = useAction();
  const [term, setTerm] = useState(q);
  const [form, setForm] = useState<PartyForm | null>(null);
  const [paying, setPaying] = useState<Balance | null>(null);
  const [history, setHistory] = useState<Balance | null>(null);

  async function save(f: PartyForm) {
    const row = { name: f.name, phone: f.phone, email: f.email, address: f.address };
    const done = await run(async () => {
      must(f.id ? await supabase.from("customers").update(row).eq("id", f.id) : await supabase.from("customers").insert(row));
    }, "Customer saved");
    if (done) setForm(null);
  }

  return (
    <div>
      <PageHeader title="Customers" description="Customer profiles, what they bought and what they owe.">
        <Button onClick={() => setForm(blankParty)}>
          <Plus className="size-4" /> Add Customer
        </Button>
      </PageHeader>
      <Panel>
        <form
          className="flex gap-2 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void navigate({ to: ".", search: term.trim() ? { q: term.trim() } : {} });
          }}
        >
          <div className="relative max-w-sm flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Search by name or phone" aria-label="Search customers" className="pl-9" />
          </div>
          <Button type="submit" variant="secondary">
            Search
          </Button>
        </form>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Customer</TableHead>
              <TableHead>Contact</TableHead>
              <TableHead className="text-right">Bought</TableHead>
              <TableHead className="text-right">Paid</TableHead>
              <TableHead className="text-right">Due</TableHead>
              <TableHead className="w-60" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.length === 0 && <EmptyRow colSpan={6}>{q ? `No customer matches "${q}".` : "No customers yet."}</EmptyRow>}
            {data.map((c) => (
              <TableRow key={c.id}>
                <TableCell>
                  <div className="font-semibold">{c.name}</div>
                  <div className="text-xs text-muted-foreground">{c.address || "—"}</div>
                </TableCell>
                <TableCell>
                  <div>{c.phone || "—"}</div>
                  <div className="text-xs text-muted-foreground">{c.email}</div>
                </TableCell>
                <TableCell className="text-right">{money(c.total_purchased)}</TableCell>
                <TableCell className="text-right">{money(c.total_paid)}</TableCell>
                <TableCell className="text-right">
                  <Pill tone={c.due > 0 ? "danger" : "success"}>{money(c.due)}</Pill>
                </TableCell>
                <TableCell className="text-right">
                  <Button variant="ghost" size="sm" onClick={() => setPaying(c)}>
                    <Banknote className="size-4" /> Receive
                  </Button>
                  <Button variant="ghost" size="icon" aria-label={`History of ${c.name}`} onClick={() => setHistory(c)}>
                    <History className="size-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Edit ${c.name}`}
                    onClick={() => setForm({ id: c.id, name: c.name, contact_person: "", phone: c.phone, email: c.email, address: c.address })}
                  >
                    <Pencil className="size-4" />
                  </Button>
                  {canManage(role) && (
                    <ConfirmDelete
                      name={c.name}
                      onConfirm={() =>
                        void run(async () => {
                          must(await supabase.from("customers").delete().eq("id", c.id));
                        }, "Customer deleted")
                      }
                    />
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Panel>

      <PartyDialog kind="customer" form={form} busy={busy} onClose={() => setForm(null)} onSave={(f) => void save(f)} />
      <PaymentDialog
        title="Receive payment"
        party={paying}
        busy={busy}
        onClose={() => setPaying(null)}
        onPay={(amount, note) => {
          if (!paying) return;
          void run(async () => {
            must(await supabase.from("customer_payments").insert({ customer_id: paying.id, amount, note, created_by: user.id }));
          }, "Payment saved").then((done) => done && setPaying(null));
        }}
      />
      <Dialog open={history !== null} onOpenChange={(o) => !o && setHistory(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>{history?.name} — history</DialogTitle>
          </DialogHeader>
          {history && <CustomerHistory id={history.id} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
