import { useEffect, useRef, useState, type FormEvent } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { keepPreviousData, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Minus, Plus, ScanLine, ShoppingCart, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Field, PageHeader, Panel, Pill } from "@/components/page";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { useAction } from "@/hooks/use-action";
import { offlineDb as supabase } from "@/lib/offline-db";
import { cartTotals, lineTotal, type CartLine } from "@/lib/cart";
import { money, num } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { customersQuery, findByBarcode, medicinesQuery, type MedicineStock } from "@/lib/queries";

const GRID = 24;

export const Route = createFileRoute("/_authenticated/pos")({
  head: () => pageHead("Point of Sale", "Search or scan medicines, build the cart and print the invoice."),
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(medicinesQuery("", 1, GRID)),
      context.queryClient.ensureQueryData(customersQuery("")),
    ]);
  },
  component: PointOfSale,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function PointOfSale() {
  const navigate = useNavigate();
  const { run, busy } = useAction();
  const searchRef = useRef<HTMLInputElement>(null);
  const [term, setTerm] = useState("");
  const [q, setQ] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [customerId, setCustomerId] = useState("walk-in");
  const [discount, setDiscount] = useState("");
  const [paid, setPaid] = useState("");

  useEffect(() => {
    const t = setTimeout(() => setQ(term.trim()), 250);
    return () => clearTimeout(t);
  }, [term]);

  const { data: customers } = useSuspenseQuery(customersQuery(""));
  const { data: results } = useQuery({ ...medicinesQuery(q, 1, GRID), placeholderData: keepPreviousData });
  const totals = cartTotals(cart, num(discount));
  const walkIn = customerId === "walk-in";

  function add(m: MedicineStock) {
    if (m.stock <= 0) {
      toast.error(`${m.name} is out of stock`);
      return;
    }
    setCart((lines) => {
      const existing = lines.find((l) => l.medicineId === m.id);
      if (!existing)
        return [...lines, { medicineId: m.id, name: m.name, price: m.selling_price, quantity: 1, discount: 0, stock: m.stock }];
      if (existing.quantity >= m.stock) {
        toast.error(`Only ${m.stock} of ${m.name} in stock`);
        return lines;
      }
      return lines.map((l) => (l.medicineId === m.id ? { ...l, quantity: l.quantity + 1 } : l));
    });
  }

  function update(id: string, patch: Partial<CartLine>) {
    setCart((lines) =>
      lines.map((l) => {
        if (l.medicineId !== id) return l;
        const next = { ...l, ...patch };
        next.quantity = Math.min(Math.max(1, Math.floor(next.quantity) || 1), l.stock);
        next.discount = Math.min(Math.max(0, next.discount), next.price * next.quantity);
        return next;
      }),
    );
  }

  // A barcode scanner types the code and presses Enter: an exact barcode match goes straight to the cart.
  async function onScan(e: FormEvent) {
    e.preventDefault();
    const code = term.trim();
    if (!code) return;
    try {
      const match = await findByBarcode(code);
      if (match) {
        add(match);
        setTerm("");
        searchRef.current?.focus();
      } else {
        setQ(code);
      }
    } catch {
      setQ(code);
    }
  }

  async function complete() {
    let saleId = "";
    const done = await run(async () => {
      const { data, error } = await supabase.rpc("create_sale", {
        _customer_id: (walkIn ? null : customerId) as unknown as string,
        _items: cart.map((l) => ({ medicine_id: l.medicineId, quantity: l.quantity, discount: l.discount })),
        _discount: totals.discount,
        _paid: walkIn || paid === "" ? totals.total : num(paid),
      });
      if (error) throw new Error(error.message);
      saleId = data;
    }, "Sale completed");
    if (done && saleId) void navigate({ to: "/invoices/$saleId", params: { saleId } });
  }

  return (
    <div>
      <PageHeader title="Point of Sale" description="Search or scan a medicine to add it to the cart." />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_440px]">
        <Panel className="p-4">
          <form onSubmit={onScan} className="relative">
            <ScanLine className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={searchRef}
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder="Search medicine or scan barcode"
              aria-label="Search medicine or scan barcode"
              className="h-11 pl-10 text-base sm:h-12"
            />
          </form>
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-3">
            {(results?.rows ?? []).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => add(m)}
                className="rounded-xl border bg-card p-3 text-left transition-colors hover:border-primary hover:bg-primary-soft disabled:opacity-50"
                disabled={m.stock <= 0}
              >
                <div className="truncate font-semibold">{m.name}</div>
                <div className="truncate text-xs text-muted-foreground">{m.generic_name || m.brand || "—"}</div>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="font-bold text-primary">{money(m.selling_price)}</span>
                  <Pill tone={m.stock <= 0 ? "danger" : m.is_low ? "warning" : "success"}>
                    {m.stock <= 0 ? "Out of stock" : `${m.stock} left`}
                  </Pill>
                </div>
              </button>
            ))}
          </div>
          {results && results.rows.length === 0 && (
            <p className="py-12 text-center text-sm text-muted-foreground">
              {q ? `No medicine matches "${q}".` : "No medicines yet. Add medicines and stock first."}
            </p>
          )}
        </Panel>

        <Panel className="flex flex-col self-start">
          <div className="flex items-center gap-2 border-b p-4 text-lg font-bold">
            <ShoppingCart className="size-5 text-primary" /> Cart
            <span className="ml-auto text-sm font-medium text-muted-foreground">{cart.length} items</span>
          </div>
          <div className="max-h-[42vh] overflow-y-auto">
            {cart.length === 0 && <p className="p-8 text-center text-sm text-muted-foreground">The cart is empty.</p>}
            {cart.map((l) => (
              <div key={l.medicineId} className="border-b p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate font-semibold">{l.name}</div>
                    <div className="text-xs text-muted-foreground">{money(l.price)} each</div>
                  </div>
                  <div className="shrink-0 font-bold">{money(lineTotal(l))}</div>
                </div>
                <div className="mt-2 flex items-center gap-1.5 sm:gap-2">
                  <Button variant="outline" size="icon" className="size-9 sm:size-8" aria-label={`Decrease ${l.name}`} onClick={() => update(l.medicineId, { quantity: l.quantity - 1 })}>
                    <Minus className="size-4" />
                  </Button>
                  <Input
                    type="number"
                    min={1}
                    max={l.stock}
                    value={l.quantity}
                    aria-label={`Quantity of ${l.name}`}
                    onChange={(e) => update(l.medicineId, { quantity: num(e.target.value) })}
                    className="h-9 w-14 text-center sm:h-8 sm:w-16"
                  />
                  <Button variant="outline" size="icon" className="size-9 sm:size-8" aria-label={`Increase ${l.name}`} onClick={() => update(l.medicineId, { quantity: l.quantity + 1 })}>
                    <Plus className="size-4" />
                  </Button>
                  <Input
                    type="number"
                    min={0}
                    step="0.01"
                    value={l.discount || ""}
                    placeholder="Disc ৳"
                    aria-label={`Discount on ${l.name}`}
                    onChange={(e) => update(l.medicineId, { discount: num(e.target.value) })}
                    className="h-9 min-w-0 flex-1 sm:h-8"
                  />
                  <Button variant="ghost" size="icon" className="size-9 sm:size-8" aria-label={`Remove ${l.name}`} onClick={() => setCart((c) => c.filter((x) => x.medicineId !== l.medicineId))}>
                    <Trash2 className="size-4 text-destructive" />
                  </Button>
                </div>
              </div>
            ))}
          </div>

          <div className="grid gap-3 p-4">
            <Field label="Customer">
              <Select value={customerId} onValueChange={setCustomerId}>
                <SelectTrigger aria-label="Customer">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="walk-in">Walk-in Customer</SelectItem>
                  {customers.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name} {c.phone ? `· ${c.phone}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Invoice discount (৳)" htmlFor="pos-discount">
                <Input id="pos-discount" type="number" min={0} step="0.01" value={discount} onChange={(e) => setDiscount(e.target.value)} />
              </Field>
              <Field label="Amount paid (৳)" htmlFor="pos-paid">
                <Input
                  id="pos-paid"
                  type="number"
                  min={0}
                  step="0.01"
                  disabled={walkIn}
                  value={walkIn ? String(totals.total) : paid}
                  placeholder={String(totals.total)}
                  onChange={(e) => setPaid(e.target.value)}
                />
              </Field>
            </div>
            {walkIn ? (
              <p className="text-xs text-muted-foreground">Walk-in sales are paid in full. Choose a customer to sell on due.</p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Due after this sale: {money(Math.max(0, totals.total - (paid === "" ? totals.total : num(paid))))}
              </p>
            )}
            <dl className="grid gap-1 border-t pt-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Subtotal</dt>
                <dd>{money(totals.subtotal)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Discount</dt>
                <dd>- {money(totals.discount)}</dd>
              </div>
              <div className="flex justify-between text-xl font-extrabold">
                <dt>Total</dt>
                <dd>{money(totals.total)}</dd>
              </div>
            </dl>
            <Button size="lg" disabled={busy || cart.length === 0} onClick={() => void complete()}>
              Complete Sale & Invoice
            </Button>
          </div>
        </Panel>
      </div>
    </div>
  );
}
