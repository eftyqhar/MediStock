import { useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { keepPreviousData, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { ArrowDownToLine, ArrowUpFromLine, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { MedicinePicker } from "@/components/medicine-picker";
import { EmptyRow, Field, PageHeader, Panel, Pill } from "@/components/page";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { must, useAction } from "@/hooks/use-action";
import { offlineDb as supabase } from "@/lib/offline-db";
import { fmtDate, fmtDateTime, isoDay, money, num } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { batchesQuery, lowStockQuery, movementsQuery, type BatchFilter } from "@/lib/queries";
import { MANAGERS, requireRole } from "@/lib/roles";

export const Route = createFileRoute("/_authenticated/inventory")({
  head: () => pageHead("Inventory & Batches", "Stock by batch, expiry dates, low stock and stock changes."),
  beforeLoad: ({ context }) => requireRole(context.role, MANAGERS),
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(batchesQuery("all")),
      context.queryClient.ensureQueryData(lowStockQuery()),
      context.queryClient.ensureQueryData(movementsQuery()),
    ]);
  },
  component: Inventory,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

const MOVEMENT_LABEL: Record<string, string> = {
  sale: "Sale",
  purchase: "Purchase",
  purchase_return: "Purchase return",
  stock_in: "Stock in",
  stock_out: "Stock out",
  adjustment: "Adjustment",
};

type StockIn = { medicine: { id: string; name: string } | null; batch: string; expiry: string; qty: string; cost: string };
type Change = { id: string; name: string; batch: string; current: number; mode: "stock_out" | "adjustment"; value: string; reason: string };

function Inventory() {
  const [filter, setFilter] = useState<BatchFilter>("all");
  const { data: batches } = useQuery({ ...batchesQuery(filter), placeholderData: keepPreviousData });
  const { data: low } = useSuspenseQuery(lowStockQuery());
  const { data: movements } = useSuspenseQuery(movementsQuery());
  const { run, busy } = useAction();
  const [stockIn, setStockIn] = useState<StockIn | null>(null);
  const [change, setChange] = useState<Change | null>(null);
  const today = isoDay(new Date());

  async function saveStockIn(e: FormEvent) {
    e.preventDefault();
    if (!stockIn) return;
    const { medicine } = stockIn;
    if (!medicine || !stockIn.batch.trim() || !stockIn.expiry || num(stockIn.qty) < 1) {
      toast.error("Choose a medicine and fill in batch number, expiry date and quantity");
      return;
    }
    const done = await run(async () => {
      must(
        await supabase.rpc("stock_in", {
          _medicine_id: medicine.id,
          _batch_number: stockIn.batch.trim().slice(0, 60),
          _expiry_date: stockIn.expiry,
          _quantity: Math.floor(num(stockIn.qty)),
          _unit_cost: num(stockIn.cost),
        }),
      );
    }, "Stock added");
    if (done) setStockIn(null);
  }

  async function saveChange(e: FormEvent) {
    e.preventDefault();
    if (!change) return;
    const value = Math.floor(num(change.value));
    const next = change.mode === "stock_out" ? change.current - value : value;
    if (change.value === "" || value < 0 || next < 0 || (change.mode === "stock_out" && value < 1)) {
      toast.error(change.mode === "stock_out" ? `Enter a quantity from 1 to ${change.current}` : "Enter the correct quantity");
      return;
    }
    const done = await run(async () => {
      must(
        await supabase.rpc("adjust_stock", {
          _batch_id: change.id,
          _new_quantity: next,
          _type: change.mode,
          _reason: change.reason.trim().slice(0, 200),
        }),
      );
    }, "Stock updated");
    if (done) setChange(null);
  }

  return (
    <div>
      <PageHeader title="Inventory & Batches" description="Stock by batch, with expiry dates and every stock change.">
        <Button onClick={() => setStockIn({ medicine: null, batch: "", expiry: "", qty: "", cost: "" })}>
          <ArrowDownToLine className="size-4" /> Stock In
        </Button>
      </PageHeader>

      <Tabs defaultValue="batches">
        <TabsList>
          <TabsTrigger value="batches">Batches</TabsTrigger>
          <TabsTrigger value="low">Low Stock ({low.length})</TabsTrigger>
          <TabsTrigger value="movements">Stock History</TabsTrigger>
        </TabsList>

        <TabsContent value="batches">
          <Panel>
            <div className="p-4">
              <Select value={filter} onValueChange={(v) => setFilter(v as BatchFilter)}>
                <SelectTrigger className="w-56" aria-label="Filter batches">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All batches in stock</SelectItem>
                  <SelectItem value="expiring">Expiring within 90 days</SelectItem>
                  <SelectItem value="expired">Expired</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Medicine</TableHead>
                  <TableHead>Batch</TableHead>
                  <TableHead>Expiry</TableHead>
                  <TableHead className="text-right">Quantity</TableHead>
                  <TableHead className="text-right">Unit cost</TableHead>
                  <TableHead className="w-56" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {(batches ?? []).length === 0 && <EmptyRow colSpan={6}>No batches here. Use Stock In or receive a purchase to add stock.</EmptyRow>}
                {(batches ?? []).map((b) => {
                  const expired = b.expiry_date < today;
                  const name = b.medicines?.name ?? "Medicine";
                  const base = { id: b.id, name, batch: b.batch_number, current: b.quantity, value: "", reason: "" };
                  return (
                    <TableRow key={b.id}>
                      <TableCell>
                        <div className="font-semibold">{name}</div>
                        <div className="text-xs text-muted-foreground">{b.medicines?.generic_name || "—"}</div>
                      </TableCell>
                      <TableCell className="font-mono text-xs">{b.batch_number}</TableCell>
                      <TableCell>
                        <span className="mr-2">{fmtDate(b.expiry_date)}</span>
                        {expired && <Pill tone="danger">Expired</Pill>}
                      </TableCell>
                      <TableCell className="text-right font-semibold">{b.quantity}</TableCell>
                      <TableCell className="text-right">{money(b.unit_cost)}</TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="sm" onClick={() => setChange({ ...base, mode: "stock_out" })}>
                          <ArrowUpFromLine className="size-4" /> Stock Out
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => setChange({ ...base, mode: "adjustment", value: String(b.quantity) })}>
                          <SlidersHorizontal className="size-4" /> Adjust
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Panel>
        </TabsContent>

        <TabsContent value="low">
          <Panel>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Medicine</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead className="text-right">In stock</TableHead>
                  <TableHead className="text-right">Low stock level</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {low.length === 0 && <EmptyRow colSpan={4}>Nothing is running low.</EmptyRow>}
                {low.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="font-semibold">{m.name}</TableCell>
                    <TableCell>{m.category_name ?? "—"}</TableCell>
                    <TableCell className="text-right">
                      <Pill tone={m.stock === 0 ? "danger" : "warning"}>{m.stock}</Pill>
                    </TableCell>
                    <TableCell className="text-right">{m.reorder_level}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Panel>
        </TabsContent>

        <TabsContent value="movements">
          <Panel>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Medicine</TableHead>
                  <TableHead>Batch</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead className="text-right">Change</TableHead>
                  <TableHead>Note</TableHead>
                  <TableHead>By</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {movements.length === 0 && <EmptyRow colSpan={7}>No stock changes yet.</EmptyRow>}
                {movements.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="whitespace-nowrap">{fmtDateTime(m.created_at)}</TableCell>
                    <TableCell className="font-semibold">{m.medicines?.name}</TableCell>
                    <TableCell className="font-mono text-xs">{m.batches?.batch_number ?? "—"}</TableCell>
                    <TableCell>{MOVEMENT_LABEL[m.type] ?? m.type}</TableCell>
                    <TableCell className="text-right">
                      <Pill tone={m.quantity >= 0 ? "success" : "danger"}>{m.quantity > 0 ? `+${m.quantity}` : m.quantity}</Pill>
                    </TableCell>
                    <TableCell>{m.reason || "—"}</TableCell>
                    <TableCell>{m.created_by_name || "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Panel>
        </TabsContent>
      </Tabs>

      <Dialog open={stockIn !== null} onOpenChange={(o) => !o && setStockIn(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Stock In</DialogTitle>
            <DialogDescription>Add a new batch of a medicine to your stock.</DialogDescription>
          </DialogHeader>
          {stockIn && (
            <form onSubmit={saveStockIn} className="grid gap-4 sm:grid-cols-2">
              <Field label="Medicine" className="sm:col-span-2">
                <MedicinePicker
                  value={stockIn.medicine}
                  onSelect={(m) => setStockIn({ ...stockIn, medicine: { id: m.id, name: m.name }, cost: stockIn.cost || String(m.purchase_price) })}
                />
              </Field>
              <Field label="Batch number" htmlFor="si-batch">
                <Input id="si-batch" value={stockIn.batch} onChange={(e) => setStockIn({ ...stockIn, batch: e.target.value })} />
              </Field>
              <Field label="Expiry date" htmlFor="si-expiry">
                <Input id="si-expiry" type="date" value={stockIn.expiry} onChange={(e) => setStockIn({ ...stockIn, expiry: e.target.value })} />
              </Field>
              <Field label="Quantity" htmlFor="si-qty">
                <Input id="si-qty" type="number" min={1} value={stockIn.qty} onChange={(e) => setStockIn({ ...stockIn, qty: e.target.value })} />
              </Field>
              <Field label="Unit cost (৳)" htmlFor="si-cost">
                <Input id="si-cost" type="number" min={0} step="0.01" value={stockIn.cost} onChange={(e) => setStockIn({ ...stockIn, cost: e.target.value })} />
              </Field>
              <DialogFooter className="sm:col-span-2">
                <Button type="submit" disabled={busy}>
                  Add to stock
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={change !== null} onOpenChange={(o) => !o && setChange(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{change?.mode === "stock_out" ? "Stock Out" : "Adjust Stock"}</DialogTitle>
            <DialogDescription>
              {change?.name} · batch {change?.batch} · {change?.current} in stock
            </DialogDescription>
          </DialogHeader>
          {change && (
            <form onSubmit={saveChange} className="grid gap-4">
              <Field label={change.mode === "stock_out" ? "Quantity to remove" : "Correct quantity"} htmlFor="ch-value">
                <Input id="ch-value" type="number" min={0} value={change.value} onChange={(e) => setChange({ ...change, value: e.target.value })} />
              </Field>
              <Field label="Reason" htmlFor="ch-reason">
                <Input id="ch-reason" value={change.reason} placeholder="Damaged, expired, recount…" onChange={(e) => setChange({ ...change, reason: e.target.value })} />
              </Field>
              <DialogFooter>
                <Button type="submit" disabled={busy}>
                  Save
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
