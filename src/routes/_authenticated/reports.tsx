import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { differenceInCalendarDays, format, parseISO, subDays } from "date-fns";
import { Printer } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyRow, Field, PageHeader, Panel, Pill } from "@/components/page";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { fmtDate, isoDay, money } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { reportsQuery } from "@/lib/queries";
import { MANAGERS, requireRole } from "@/lib/roles";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function range(search: { from?: string; to?: string }) {
  const to = search.to ?? isoDay(new Date());
  let from = search.from ?? isoDay(subDays(parseISO(to), 29));
  if (from > to) from = to;
  // Reports cover at most one year at a time.
  if (differenceInCalendarDays(parseISO(to), parseISO(from)) > 366) from = isoDay(subDays(parseISO(to), 366));
  return { from, to };
}

export const Route = createFileRoute("/_authenticated/reports")({
  head: () => pageHead("Reports", "Sales, profit and loss, purchases, stock and expiry reports."),
  validateSearch: (s: Record<string, unknown>): { from?: string; to?: string } => {
    const out: { from?: string; to?: string } = {};
    const from = s["from"];
    const to = s["to"];
    if (typeof from === "string" && DAY.test(from) && !Number.isNaN(Date.parse(from))) out.from = from;
    if (typeof to === "string" && DAY.test(to) && !Number.isNaN(Date.parse(to))) out.to = to;
    return out;
  },
  loaderDeps: ({ search }) => range(search),
  beforeLoad: ({ context }) => requireRole(context.role, MANAGERS),
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(reportsQuery(deps.from, deps.to)),
  component: Reports,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function Summary({ label, value, tone }: { label: string; value: string; tone?: "good" | "bad" }) {
  return (
    <Panel className="p-4">
      <div className="text-sm text-muted-foreground">{label}</div>
      <div className={`mt-1 text-2xl font-extrabold ${tone === "good" ? "text-success" : tone === "bad" ? "text-destructive" : ""}`}>{value}</div>
    </Panel>
  );
}

function Reports() {
  const { from, to } = range(Route.useSearch());
  const navigate = Route.useNavigate();
  const { data } = useSuspenseQuery(reportsQuery(from, to));
  const [group, setGroup] = useState<"day" | "month">("day");
  const today = isoDay(new Date());

  const buckets = new Map<string, { label: string; revenue: number; cost: number; profit: number; invoices: number }>();
  for (const d of data.sales) {
    const key = group === "day" ? d.day : d.day.slice(0, 7);
    const b = buckets.get(key) ?? {
      label: format(parseISO(d.day), group === "day" ? "MMM d" : "MMM yyyy"),
      revenue: 0,
      cost: 0,
      profit: 0,
      invoices: 0,
    };
    b.revenue += Number(d.revenue);
    b.cost += Number(d.cost);
    b.profit += Number(d.profit);
    b.invoices += Number(d.invoices);
    buckets.set(key, b);
  }
  const rows = [...buckets.values()];
  const revenue = rows.reduce((s, r) => s + r.revenue, 0);
  const cost = rows.reduce((s, r) => s + r.cost, 0);
  const invoices = rows.reduce((s, r) => s + r.invoices, 0);
  const purchased = data.purchases.reduce((s, r) => s + Number(r.total), 0);
  const stockValue = data.stock.reduce((s, r) => s + Number(r.stock_value), 0);
  const stockRetail = data.stock.reduce((s, r) => s + r.stock * r.selling_price, 0);

  return (
    <div>
      <PageHeader title="Reports" description={`${fmtDate(from)} to ${fmtDate(to)}`}>
        <Field label="From" htmlFor="r-from">
          <Input id="r-from" type="date" value={from} max={to} onChange={(e) => e.target.value && void navigate({ to: ".", search: { from: e.target.value, to } })} />
        </Field>
        <Field label="To" htmlFor="r-to">
          <Input id="r-to" type="date" value={to} max={today} onChange={(e) => e.target.value && void navigate({ to: ".", search: { from, to: e.target.value } })} />
        </Field>
        <Button variant="outline" className="self-end" onClick={() => window.print()}>
          <Printer className="size-4" /> Print
        </Button>
      </PageHeader>

      <Tabs defaultValue="sales">
        <TabsList className="print:hidden">
          <TabsTrigger value="sales">Sales</TabsTrigger>
          <TabsTrigger value="pnl">Profit & Loss</TabsTrigger>
          <TabsTrigger value="purchases">Purchases</TabsTrigger>
          <TabsTrigger value="stock">Stock</TabsTrigger>
          <TabsTrigger value="expiry">Expiry</TabsTrigger>
        </TabsList>

        <TabsContent value="sales" className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Summary label="Total sales" value={money(revenue)} />
            <Summary label="Invoices" value={String(invoices)} />
            <Summary label="Average invoice" value={money(invoices ? revenue / invoices : 0)} />
          </div>
          <Panel className="p-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="font-bold">{group === "day" ? "Daily sales" : "Monthly sales"}</h2>
              <Select value={group} onValueChange={(v) => setGroup(v === "month" ? "month" : "day")}>
                <SelectTrigger className="w-32 print:hidden" aria-label="Group by">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="day">Daily</SelectItem>
                  <SelectItem value="month">Monthly</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={rows}>
                  <CartesianGrid stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} minTickGap={16} />
                  <YAxis tickLine={false} axisLine={false} fontSize={12} width={48} />
                  <Tooltip formatter={(v) => [money(Number(v)), "Sales"]} contentStyle={{ borderRadius: 10, border: "1px solid var(--border)", background: "var(--card)" }} />
                  <Bar dataKey="revenue" fill="var(--chart-1)" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>
          <Panel>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{group === "day" ? "Day" : "Month"}</TableHead>
                  <TableHead className="text-right">Invoices</TableHead>
                  <TableHead className="text-right">Sales</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.filter((r) => r.invoices > 0).length === 0 && <EmptyRow colSpan={3}>No sales in this period.</EmptyRow>}
                {rows
                  .filter((r) => r.invoices > 0)
                  .map((r) => (
                    <TableRow key={r.label}>
                      <TableCell>{r.label}</TableCell>
                      <TableCell className="text-right">{r.invoices}</TableCell>
                      <TableCell className="text-right font-semibold">{money(r.revenue)}</TableCell>
                    </TableRow>
                  ))}
              </TableBody>
            </Table>
          </Panel>
        </TabsContent>

        <TabsContent value="pnl" className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Summary label="Sales revenue" value={money(revenue)} />
            <Summary label="Cost of medicines sold" value={money(cost)} />
            <Summary label={revenue - cost >= 0 ? "Gross profit" : "Gross loss"} value={money(revenue - cost)} tone={revenue - cost >= 0 ? "good" : "bad"} />
            <Summary label="Profit margin" value={revenue ? `${Math.round(((revenue - cost) / revenue) * 1000) / 10}%` : "—"} />
          </div>
          <Panel>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{group === "day" ? "Day" : "Month"}</TableHead>
                  <TableHead className="text-right">Revenue</TableHead>
                  <TableHead className="text-right">Cost</TableHead>
                  <TableHead className="text-right">Profit</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.filter((r) => r.invoices > 0).length === 0 && <EmptyRow colSpan={4}>No sales in this period.</EmptyRow>}
                {rows
                  .filter((r) => r.invoices > 0)
                  .map((r) => (
                    <TableRow key={r.label}>
                      <TableCell>{r.label}</TableCell>
                      <TableCell className="text-right">{money(r.revenue)}</TableCell>
                      <TableCell className="text-right">{money(r.cost)}</TableCell>
                      <TableCell className={`text-right font-semibold ${r.profit >= 0 ? "text-success" : "text-destructive"}`}>{money(r.profit)}</TableCell>
                    </TableRow>
                  ))}
              </TableBody>
            </Table>
          </Panel>
        </TabsContent>

        <TabsContent value="purchases" className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Summary label="Total purchased (received, after returns)" value={money(purchased)} />
            <Summary label="Purchases" value={String(data.purchases.reduce((s, r) => s + Number(r.purchases), 0))} />
          </div>
          <Panel>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Day</TableHead>
                  <TableHead className="text-right">Purchases</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.purchases.length === 0 && <EmptyRow colSpan={3}>No purchases in this period.</EmptyRow>}
                {data.purchases.map((r) => (
                  <TableRow key={r.day}>
                    <TableCell>{fmtDate(r.day)}</TableCell>
                    <TableCell className="text-right">{r.purchases}</TableCell>
                    <TableCell className="text-right font-semibold">{money(r.total)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Panel>
        </TabsContent>

        <TabsContent value="stock" className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Summary label="Stock value at cost" value={money(stockValue)} />
            <Summary label="Stock value at selling price" value={money(stockRetail)} />
            <Summary label="Medicines low on stock" value={String(data.stock.filter((m) => m.is_low).length)} tone="bad" />
          </div>
          <Panel>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Medicine</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead className="text-right">In stock</TableHead>
                  <TableHead className="text-right">Expired qty</TableHead>
                  <TableHead>Next expiry</TableHead>
                  <TableHead className="text-right">Value at cost</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.stock.length === 0 && <EmptyRow colSpan={6}>No medicines yet.</EmptyRow>}
                {data.stock.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="font-semibold">{m.name}</TableCell>
                    <TableCell>{m.category_name ?? "—"}</TableCell>
                    <TableCell className="text-right">
                      <Pill tone={m.stock === 0 ? "danger" : m.is_low ? "warning" : "success"}>{m.stock}</Pill>
                    </TableCell>
                    <TableCell className="text-right">{m.expired_qty || "—"}</TableCell>
                    <TableCell>{fmtDate(m.nearest_expiry)}</TableCell>
                    <TableCell className="text-right">{money(m.stock_value)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Panel>
        </TabsContent>

        <TabsContent value="expiry">
          <Panel>
            <div className="p-4 text-sm text-muted-foreground">Batches in stock that have expired or expire within 90 days.</div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Medicine</TableHead>
                  <TableHead>Batch</TableHead>
                  <TableHead>Expiry</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Quantity</TableHead>
                  <TableHead className="text-right">Value at cost</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.expiry.length === 0 && <EmptyRow colSpan={6}>Nothing is expired or close to expiry.</EmptyRow>}
                {data.expiry.map((b) => (
                  <TableRow key={b.id}>
                    <TableCell className="font-semibold">{b.medicines?.name}</TableCell>
                    <TableCell className="font-mono text-xs">{b.batch_number}</TableCell>
                    <TableCell>{fmtDate(b.expiry_date)}</TableCell>
                    <TableCell>{b.expiry_date < today ? <Pill tone="danger">Expired</Pill> : <Pill tone="warning">Expiring Soon</Pill>}</TableCell>
                    <TableCell className="text-right">{b.quantity}</TableCell>
                    <TableCell className="text-right">{money(b.quantity * b.unit_cost)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Panel>
        </TabsContent>
      </Tabs>
    </div>
  );
}
