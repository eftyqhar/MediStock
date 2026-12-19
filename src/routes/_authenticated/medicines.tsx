import { useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Pencil, Plus, Search } from "lucide-react";
import { z } from "zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmDelete } from "@/components/confirm-delete";
import { EmptyRow, Field, PageHeader, Panel, Pill } from "@/components/page";
import { Pager } from "@/components/pager";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { must, useAction } from "@/hooks/use-action";
import { offlineDb as supabase } from "@/lib/offline-db";
import { money } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { PAGE_SIZE, categoriesQuery, medicinesQuery, type MedicineStock } from "@/lib/queries";
import { canManage } from "@/lib/roles";

export const Route = createFileRoute("/_authenticated/medicines")({
  head: () => pageHead("Medicines", "Every medicine you sell, with prices, barcodes and current stock."),
  validateSearch: (s: Record<string, unknown>): { q?: string; page?: number } => {
    const out: { q?: string; page?: number } = {};
    const q = s["q"];
    if (typeof q === "string" && q.trim()) out.q = q.trim().slice(0, 100);
    const page = Number(s["page"]);
    if (Number.isInteger(page) && page > 1) out.page = page;
    return out;
  },
  loaderDeps: ({ search }) => ({ q: search.q ?? "", page: search.page ?? 1 }),
  loader: async ({ context, deps }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(medicinesQuery(deps.q, deps.page)),
      context.queryClient.ensureQueryData(categoriesQuery()),
    ]);
  },
  component: Medicines,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

const schema = z.object({
  name: z.string().trim().min(1, "Medicine name is required").max(150),
  generic_name: z.string().trim().max(150),
  brand: z.string().trim().max(150),
  barcode: z.string().trim().max(64),
  purchase_price: z.number().min(0, "Purchase price can't be negative"),
  selling_price: z.number().min(0, "Selling price can't be negative"),
  reorder_level: z.number().int("Low stock level must be a whole number").min(0),
  description: z.string().trim().max(1000),
});

type Form = {
  id: string | null;
  name: string;
  generic_name: string;
  brand: string;
  category_id: string;
  barcode: string;
  purchase_price: string;
  selling_price: string;
  reorder_level: string;
  description: string;
};

const blank: Form = {
  id: null,
  name: "",
  generic_name: "",
  brand: "",
  category_id: "none",
  barcode: "",
  purchase_price: "",
  selling_price: "",
  reorder_level: "20",
  description: "",
};

function Medicines() {
  const { role } = Route.useRouteContext();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const q = search.q ?? "";
  const page = search.page ?? 1;
  const { data } = useSuspenseQuery(medicinesQuery(q, page));
  const { data: categories } = useSuspenseQuery(categoriesQuery());
  const manage = canManage(role);
  const { run, busy } = useAction();
  const [term, setTerm] = useState(q);
  const [form, setForm] = useState<Form | null>(null);

  const set = (patch: Partial<Form>) => setForm((f) => (f ? { ...f, ...patch } : f));

  function edit(m: MedicineStock) {
    setForm({
      id: m.id,
      name: m.name,
      generic_name: m.generic_name,
      brand: m.brand,
      category_id: m.category_id ?? "none",
      barcode: m.barcode ?? "",
      purchase_price: String(m.purchase_price),
      selling_price: String(m.selling_price),
      reorder_level: String(m.reorder_level),
      description: m.description,
    });
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    const parsed = schema.safeParse({
      name: form.name,
      generic_name: form.generic_name,
      brand: form.brand,
      barcode: form.barcode,
      purchase_price: Number(form.purchase_price || 0),
      selling_price: Number(form.selling_price || 0),
      reorder_level: Number(form.reorder_level || 0),
      description: form.description,
    });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Check the form");
      return;
    }
    const row = {
      ...parsed.data,
      barcode: parsed.data.barcode || null,
      category_id: form.category_id === "none" ? null : form.category_id,
    };
    const done = await run(
      async () => {
        must(
          form.id
            ? await supabase.from("medicines").update(row).eq("id", form.id)
            : await supabase.from("medicines").insert(row),
        );
      },
      form.id ? "Medicine updated" : "Medicine added",
    );
    if (done) setForm(null);
  }

  return (
    <div>
      <PageHeader title="Medicines" description="Every medicine you sell, with prices and current stock.">
        {manage && (
          <Button onClick={() => setForm(blank)}>
            <Plus className="size-4" /> Add Medicine
          </Button>
        )}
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
            <Input
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder="Search by name, generic, brand or barcode"
              aria-label="Search medicines"
              className="pl-9"
            />
          </div>
          <Button type="submit" variant="secondary">
            Search
          </Button>
        </form>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Medicine</TableHead>
              <TableHead>Brand</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>Barcode</TableHead>
              {manage && <TableHead className="text-right">Purchase</TableHead>}
              <TableHead className="text-right">Selling</TableHead>
              <TableHead className="text-right">Stock</TableHead>
              {manage && <TableHead className="w-24" />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.rows.length === 0 && (
              <EmptyRow colSpan={8}>
                {q ? `No medicine matches "${q}".` : "No medicines yet. Add your first one to get started."}
              </EmptyRow>
            )}
            {data.rows.map((m) => (
              <TableRow key={m.id}>
                <TableCell>
                  <div className="font-semibold">{m.name}</div>
                  <div className="text-xs text-muted-foreground">{m.generic_name || "—"}</div>
                </TableCell>
                <TableCell>{m.brand || "—"}</TableCell>
                <TableCell>{m.category_name ?? "—"}</TableCell>
                <TableCell className="font-mono text-xs">{m.barcode ?? "—"}</TableCell>
                {manage && <TableCell className="text-right">{money(m.purchase_price)}</TableCell>}
                <TableCell className="text-right font-semibold">{money(m.selling_price)}</TableCell>
                <TableCell className="text-right">
                  <Pill tone={m.stock === 0 ? "danger" : m.is_low ? "warning" : "success"}>{m.stock}</Pill>
                </TableCell>
                {manage && (
                  <TableCell className="text-right">
                    <Button variant="ghost" size="icon" aria-label={`Edit ${m.name}`} onClick={() => edit(m)}>
                      <Pencil className="size-4" />
                    </Button>
                    <ConfirmDelete
                      name={m.name}
                      onConfirm={() =>
                        void run(async () => {
                          must(await supabase.from("medicines").delete().eq("id", m.id));
                        }, "Medicine deleted")
                      }
                    />
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <Pager
          page={page}
          pageSize={PAGE_SIZE}
          count={data.count}
          onPage={(p) => void navigate({ to: ".", search: (prev) => ({ ...prev, page: p }) })}
        />
      </Panel>

      <Dialog open={form !== null} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{form?.id ? "Edit medicine" : "Add medicine"}</DialogTitle>
          </DialogHeader>
          {form && (
            <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
              <Field label="Medicine name" htmlFor="m-name">
                <Input id="m-name" value={form.name} onChange={(e) => set({ name: e.target.value })} />
              </Field>
              <Field label="Generic name" htmlFor="m-generic">
                <Input id="m-generic" value={form.generic_name} onChange={(e) => set({ generic_name: e.target.value })} />
              </Field>
              <Field label="Brand" htmlFor="m-brand">
                <Input id="m-brand" value={form.brand} onChange={(e) => set({ brand: e.target.value })} />
              </Field>
              <Field label="Category">
                <Select value={form.category_id} onValueChange={(v) => set({ category_id: v })}>
                  <SelectTrigger aria-label="Category">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No category</SelectItem>
                    {categories.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Barcode" htmlFor="m-barcode">
                <Input id="m-barcode" value={form.barcode} onChange={(e) => set({ barcode: e.target.value })} placeholder="Scan or type" />
              </Field>
              <Field label="Low stock level" htmlFor="m-reorder">
                <Input id="m-reorder" type="number" min={0} value={form.reorder_level} onChange={(e) => set({ reorder_level: e.target.value })} />
              </Field>
              <Field label="Purchase price (৳)" htmlFor="m-purchase">
                <Input id="m-purchase" type="number" min={0} step="0.01" value={form.purchase_price} onChange={(e) => set({ purchase_price: e.target.value })} />
              </Field>
              <Field label="Selling price (৳)" htmlFor="m-selling">
                <Input id="m-selling" type="number" min={0} step="0.01" value={form.selling_price} onChange={(e) => set({ selling_price: e.target.value })} />
              </Field>
              <Field label="Description" htmlFor="m-desc" className="sm:col-span-2">
                <Textarea id="m-desc" rows={3} value={form.description} onChange={(e) => set({ description: e.target.value })} />
              </Field>
              <DialogFooter className="sm:col-span-2">
                <Button type="button" variant="outline" onClick={() => setForm(null)}>
                  Cancel
                </Button>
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
