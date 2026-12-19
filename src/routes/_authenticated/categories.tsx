import { useState, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmDelete } from "@/components/confirm-delete";
import { EmptyRow, Field, PageHeader, Panel } from "@/components/page";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { must, useAction } from "@/hooks/use-action";
import { offlineDb as supabase } from "@/lib/offline-db";
import { pageHead } from "@/lib/head";
import { categoriesQuery } from "@/lib/queries";
import { MANAGERS, requireRole } from "@/lib/roles";

export const Route = createFileRoute("/_authenticated/categories")({
  head: () => pageHead("Categories", "Group your medicines into categories."),
  beforeLoad: ({ context }) => requireRole(context.role, MANAGERS),
  loader: ({ context }) => context.queryClient.ensureQueryData(categoriesQuery()),
  component: Categories,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function Categories() {
  const { data } = useSuspenseQuery(categoriesQuery());
  const { run, busy } = useAction();
  const [form, setForm] = useState<{ id: string | null; name: string } | null>(null);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!form) return;
    const name = form.name.trim().slice(0, 80);
    if (!name) return;
    const done = await run(async () => {
      must(
        form.id
          ? await supabase.from("categories").update({ name }).eq("id", form.id)
          : await supabase.from("categories").insert({ name }),
      );
    }, "Category saved");
    if (done) setForm(null);
  }

  return (
    <div className="max-w-3xl">
      <PageHeader title="Categories" description="Group your medicines so they're easier to find.">
        <Button onClick={() => setForm({ id: null, name: "" })}>
          <Plus className="size-4" /> Add Category
        </Button>
      </PageHeader>
      <Panel>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Category</TableHead>
              <TableHead className="text-right">Medicines</TableHead>
              <TableHead className="w-24" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.length === 0 && <EmptyRow colSpan={3}>No categories yet.</EmptyRow>}
            {data.map((c) => (
              <TableRow key={c.id}>
                <TableCell className="font-semibold">{c.name}</TableCell>
                <TableCell className="text-right">{c.medicines[0]?.count ?? 0}</TableCell>
                <TableCell className="text-right">
                  <Button variant="ghost" size="icon" aria-label={`Rename ${c.name}`} onClick={() => setForm({ id: c.id, name: c.name })}>
                    <Pencil className="size-4" />
                  </Button>
                  <ConfirmDelete
                    name={c.name}
                    onConfirm={() =>
                      void run(async () => {
                        must(await supabase.from("categories").delete().eq("id", c.id));
                      }, "Category deleted")
                    }
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Panel>

      <Dialog open={form !== null} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{form?.id ? "Rename category" : "Add category"}</DialogTitle>
          </DialogHeader>
          {form && (
            <form onSubmit={save} className="grid gap-4">
              <Field label="Name" htmlFor="c-name">
                <Input id="c-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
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
