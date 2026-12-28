import { useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CalendarDays,
  CircleDollarSign,
  Package,
  Pill as PillIcon,
  PlusCircle,
  Receipt,
  ShoppingBag,
  ShoppingCart,
  UserPlus,
  Zap,
} from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Panel, Pill } from "@/components/page";
import { RouteError, RouteNotFound } from "@/components/route-states";
import bannerImg from "@/assets/medistock-banner.jpg";
import { fmtDate, fmtDateTime, money } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { useLang } from "@/lib/i18n";
import { dashboardQuery } from "@/lib/queries";
import { canManage } from "@/lib/roles";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => pageHead("Dashboard", "Today's sales, revenue, stock alerts and recent transactions."),
  loader: ({ context }) => context.queryClient.ensureQueryData(dashboardQuery()),
  component: Dashboard,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

const TONE = {
  blue: { card: "bg-primary-soft", text: "text-primary" },
  green: { card: "bg-success-soft", text: "text-success" },
  purple: { card: "bg-info-soft", text: "text-info" },
  red: { card: "bg-destructive-soft", text: "text-destructive" },
} as const;

function StatCard({
  tone,
  icon: Icon,
  label,
  value,
  children,
}: {
  tone: keyof typeof TONE;
  icon: typeof PillIcon;
  label: string;
  value: string;
  children?: React.ReactNode;
}) {
  const t = TONE[tone];
  return (
    <div className={cn("relative overflow-hidden rounded-2xl border p-5 shadow-card", t.card)}>
      <div className="relative z-10 flex items-center gap-4 pb-8">
        <div className="grid size-14 shrink-0 place-items-center rounded-2xl bg-card/80">
          <Icon className={cn("size-8", t.text)} />
        </div>
        <div className="min-w-0">
          <div className="text-sm font-semibold text-foreground/80">{label}</div>
          <div className={cn("truncate text-3xl font-extrabold tracking-tight", tone === "red" ? t.text : "text-foreground")}>
            {value}
          </div>
        </div>
        {children}
      </div>
      <svg
        viewBox="0 0 400 60"
        preserveAspectRatio="none"
        className={cn("absolute inset-x-0 bottom-0 h-12 w-full opacity-40", t.text)}
        aria-hidden="true"
      >
        <path d="M0 40c50-20 90-20 140 0s90 20 140-5 80-30 120-15v40H0z" fill="currentColor" />
      </svg>
    </div>
  );
}

function Dashboard() {
  const { user, role } = Route.useRouteContext();
  const { t: tr } = useLang();
  const { data } = useSuspenseQuery(dashboardQuery());
  const [days, setDays] = useState("7");
  const manage = canManage(role);

  const chart = data.chart.slice(-Number(days)).map((d) => ({
    label: format(parseISO(d.day), Number(days) === 7 ? "EEE" : "MMM d"),
    revenue: Number(d.revenue),
  }));

  const transactions = [
    ...data.sales.map((s) => ({
      key: `s-${s.id}`,
      no: s.invoice_no,
      kind: "sale" as const,
      details: `Sale - ${s.customers?.name ?? "Walk-in Customer"}`,
      amount: s.total,
      at: s.created_at,
      saleId: s.id,
    })),
    ...data.purchases.map((p) => ({
      key: `p-${p.id}`,
      no: p.invoice_no,
      kind: "purchase" as const,
      details: `Purchase - ${p.suppliers?.name ?? "Supplier"}`,
      amount: p.total,
      at: p.created_at,
      saleId: null,
    })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 6);

  const alertsTo = manage ? "/inventory" : "/medicines";

  return (
    <div className="mx-auto max-w-[1500px]">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">
            {tr("Welcome back,", "স্বাগতম,")} <span className="font-semibold">{user.name}!</span>
          </h1>
          <p className="mt-1 text-muted-foreground">
            {tr("Here's what's happening at your pharmacy today. 👋", "আজ আপনার ফার্মেসির সারসংক্ষেপ। 👋")}
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-xl border bg-card px-3 py-2 text-sm font-semibold">
          <CalendarDays className="size-4" />
          {format(new Date(), "EEEE, MMM d, yyyy")}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard tone="blue" icon={PillIcon} label={tr("Total Medicines", "মোট ওষুধ")} value={data.stats.total_medicines.toLocaleString()} />
        <StatCard tone="green" icon={ShoppingCart} label={tr("Today's Sales", "আজকের বিক্রয়")} value={money(data.stats.today_sales)} />
        <StatCard tone="purple" icon={CircleDollarSign} label={tr("Monthly Revenue", "মাসিক আয়")} value={money(data.stats.month_revenue)} />
        <StatCard tone="red" icon={AlertTriangle} label={tr("Low Stock Alerts", "কম স্টক সতর্কতা")} value={String(data.stats.low_stock)}>
          <Link to={alertsTo} className="ml-auto flex shrink-0 items-center gap-1 self-end text-sm font-semibold text-destructive">
            {tr("View All", "সব দেখুন")} <ArrowRight className="size-4" />
          </Link>
        </StatCard>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <Panel className="p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-lg font-bold">
              <BarChart3 className="size-5 text-primary" /> {tr("Sales Overview", "বিক্রয়ের সারসংক্ষেপ")}
            </h2>
            <Select value={days} onValueChange={setDays}>
              <SelectTrigger className="w-36" aria-label="Chart range">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="7">{tr("Last 7 Days", "গত ৭ দিন")}</SelectItem>
                <SelectItem value="30">{tr("Last 30 Days", "গত ৩০ দিন")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chart} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
                <defs>
                  <linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="var(--border)" />
                <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} minTickGap={16} />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  fontSize={12}
                  width={44}
                  tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 100) / 10}k` : String(v))}
                />
                <Tooltip
                  formatter={(v) => [money(Number(v)), "Sales"]}
                  contentStyle={{ borderRadius: 10, border: "1px solid var(--border)", background: "var(--card)" }}
                />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  stroke="var(--chart-1)"
                  strokeWidth={2.5}
                  fill="url(#salesFill)"
                  dot={Number(days) === 7 ? { r: 4, fill: "var(--chart-1)" } : false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel>
          <div className="flex items-center justify-between gap-3 p-5 pb-3">
            <h2 className="flex items-center gap-2 text-lg font-bold">
              <Receipt className="size-5 text-primary" /> {tr("Recent Transactions", "সাম্প্রতিক লেনদেন")}
            </h2>
            <Link to="/sales" className="flex items-center gap-1 text-sm font-semibold text-primary">
              {tr("View All", "সব দেখুন")} <ArrowRight className="size-4" />
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/60 text-left text-xs font-semibold text-muted-foreground">
                <tr>
                  <th className="px-5 py-2">#</th>
                  <th className="px-2 py-2">{tr("Type", "ধরন")}</th>
                  <th className="px-2 py-2">{tr("Details", "বিবরণ")}</th>
                  <th className="px-2 py-2">{tr("Amount", "পরিমাণ")}</th>
                  <th className="px-5 py-2">{tr("Date", "তারিখ")}</th>
                </tr>
              </thead>
              <tbody>
                {transactions.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-5 py-10 text-center text-muted-foreground">
                      {tr("No transactions yet. Your first sale will show up here.", "এখনো কোনো লেনদেন নেই। আপনার প্রথম বিক্রয় এখানে দেখা যাবে।")}
                    </td>
                  </tr>
                )}
                {transactions.map((t) => (
                  <tr key={t.key} className="border-t">
                    <td className="px-5 py-2.5 font-medium">
                      {t.saleId ? (
                        <Link to="/invoices/$saleId" params={{ saleId: t.saleId }} className="hover:underline">
                          #{t.no}
                        </Link>
                      ) : (
                        `#${t.no}`
                      )}
                    </td>
                    <td className="px-2 py-2.5">
                      {t.kind === "sale" ? (
                        <ShoppingCart className="size-4 text-success" aria-label="Sale" />
                      ) : (
                        <ShoppingBag className="size-4 text-info" aria-label="Purchase" />
                      )}
                    </td>
                    <td className="px-2 py-2.5">{t.details}</td>
                    <td className="whitespace-nowrap px-2 py-2.5 font-semibold">{money(t.amount)}</td>
                    <td className="whitespace-nowrap px-5 py-2.5 text-muted-foreground">{fmtDateTime(t.at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2 xl:grid-cols-[1.2fr_1fr_1.35fr]">
        <Panel className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-lg font-bold">
              <AlertTriangle className="size-5 text-destructive" /> {tr("Stock Alerts", "স্টক সতর্কতা")}
            </h2>
            <Link to={alertsTo} className="flex items-center gap-1 text-sm font-semibold text-destructive">
              {tr("View All", "সব দেখুন")} <ArrowRight className="size-4" />
            </Link>
          </div>
          {data.low.length === 0 && data.expiring.length === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">{tr("No stock alerts right now.", "এই মুহূর্তে কোনো স্টক সতর্কতা নেই।")}</p>
          )}
          <ul className="divide-y">
            {data.low.map((m) => (
              <li key={m.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-2.5">
                <span className="grid size-9 place-items-center rounded-lg bg-primary-soft">
                  <Package className="size-4 text-primary" />
                </span>
                <div className="min-w-0">
                  <div className="truncate font-semibold">{m.name}</div>
                  <div className="text-xs text-destructive">{tr(`Only ${m.stock} pcs left`, `মাত্র ${m.stock}টি বাকি`)}</div>
                </div>
                <Pill tone="danger">{tr("Low Stock", "স্টক কম")}</Pill>
              </li>
            ))}
            {data.expiring.map((b) => {
              const expired = b.expiry_date < format(new Date(), "yyyy-MM-dd");
              return (
                <li key={b.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-2.5">
                  <span className="grid size-9 place-items-center rounded-lg bg-warning-soft">
                    <Package className="size-4 text-warning" />
                  </span>
                  <div className="min-w-0">
                    <div className="truncate font-semibold">{b.medicines?.name}</div>
                    <div className="text-xs text-destructive">
                      {expired ? tr("Expired on", "মেয়াদ শেষ হয়েছে") : tr("Expires on", "মেয়াদ শেষ হবে")}: {fmtDate(b.expiry_date)}
                    </div>
                  </div>
                  <Pill tone={expired ? "danger" : "warning"}>{expired ? tr("Expired", "মেয়াদোত্তীর্ণ") : tr("Expiring Soon", "মেয়াদ আসন্ন")}</Pill>
                </li>
              );
            })}
          </ul>
        </Panel>

        <Panel className="p-5">
          <h2 className="mb-3 flex items-center gap-2 text-lg font-bold">
            <Zap className="size-5 text-primary" /> {tr("Quick Actions", "দ্রুত কাজ")}
          </h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Button asChild variant="ghost" className="h-24 flex-col gap-2 rounded-xl bg-primary-soft text-foreground hover:bg-primary-soft/70">
              <Link to="/pos">
                <ShoppingCart className="size-7! text-primary" /> {tr("New Sale", "নতুন বিক্রয়")}
              </Link>
            </Button>
            {manage && (
              <>
                <Button asChild variant="ghost" className="h-24 flex-col gap-2 rounded-xl bg-success-soft text-foreground hover:bg-success-soft/70">
                  <Link to="/medicines">
                    <PlusCircle className="size-7! text-success" /> {tr("Add Medicine", "ওষুধ যোগ করুন")}
                  </Link>
                </Button>
                <Button asChild variant="ghost" className="h-24 flex-col gap-2 rounded-xl bg-info-soft text-foreground hover:bg-info-soft/70">
                  <Link to="/purchases">
                    <Package className="size-7! text-info" /> {tr("New Purchase", "নতুন ক্রয়")}
                  </Link>
                </Button>
              </>
            )}
          </div>
          <Button asChild variant="ghost" className="mt-2 h-14 w-full gap-3 rounded-xl bg-warning-soft text-base font-semibold text-foreground hover:bg-warning-soft/70">
            <Link to="/customers">
              <UserPlus className="size-6! text-warning" /> {tr("Add Customer", "কাস্টমার যোগ করুন")}
            </Link>
          </Button>
        </Panel>

        <div className="relative min-h-52 overflow-hidden rounded-2xl bg-sidebar shadow-card lg:col-span-2 xl:col-span-1">
          <img
            src={bannerImg}
            alt="Medicine bottles, tablets and capsules"
            loading="lazy"
            className="absolute inset-0 size-full object-cover object-right"
          />
          <div className="relative z-10 p-6">
            <div className="text-3xl font-extrabold text-white">
              Medi<span className="text-[#2fd3a7]">Stock</span>
            </div>
            <div className="mt-1 text-lg font-bold leading-snug text-white">
              {tr("Smart Pharmacy.", "স্মার্ট ফার্মেসি।")}
              <br />
              {tr("Smarter Management.", "স্মার্টার ম্যানেজমেন্ট।")}
            </div>
            <div className="mt-2 text-sm text-white/80">{tr("Manage • Track • Grow", "পরিচালনা • ট্র্যাকিং • উন্নতি")}</div>
            {manage && (
              <Button asChild variant="secondary" size="sm" className="mt-4 rounded-full bg-white text-foreground hover:bg-white/90">
                <Link to="/reports">
                  {tr("View Reports", "রিপোর্ট দেখুন")} <ArrowRight className="size-4" />
                </Link>
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
