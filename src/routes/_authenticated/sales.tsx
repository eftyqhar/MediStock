import { Link, createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { FileText, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyRow, PageHeader, Panel, Pill } from "@/components/page";
import { Pager } from "@/components/pager";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { fmtDateTime, money } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { PAGE_SIZE, salesQuery } from "@/lib/queries";

export const Route = createFileRoute("/_authenticated/sales")({
  head: () => pageHead("Sales & Invoices", "Every sale made, with its invoice."),
  validateSearch: (s: Record<string, unknown>): { page?: number } => {
    const page = Number(s["page"]);
    return Number.isInteger(page) && page > 1 ? { page } : {};
  },
  loaderDeps: ({ search }) => ({ page: search.page ?? 1 }),
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(salesQuery(deps.page)),
  component: Sales,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function Sales() {
  const page = Route.useSearch().page ?? 1;
  const navigate = Route.useNavigate();
  const { data } = useSuspenseQuery(salesQuery(page));

  return (
    <div>
      <PageHeader title="Sales & Invoices" description="Every sale made, newest first.">
        <Button asChild>
          <Link to="/pos">
            <Plus className="size-4" /> New Sale
          </Link>
        </Button>
      </PageHeader>
      <Panel>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Invoice</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead>Sold by</TableHead>
              <TableHead className="text-right">Discount</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="text-right">Paid</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-28" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.rows.length === 0 && <EmptyRow colSpan={9}>No sales yet.</EmptyRow>}
            {data.rows.map((s) => (
              <TableRow key={s.id}>
                <TableCell className="font-semibold">#{s.invoice_no}</TableCell>
                <TableCell className="whitespace-nowrap">{fmtDateTime(s.created_at)}</TableCell>
                <TableCell>{s.customers?.name ?? "Walk-in Customer"}</TableCell>
                <TableCell>{s.created_by_name || "—"}</TableCell>
                <TableCell className="text-right">{money(s.discount)}</TableCell>
                <TableCell className="text-right font-semibold">{money(s.total)}</TableCell>
                <TableCell className="text-right">{money(s.paid)}</TableCell>
                <TableCell>
                  {s.paid >= s.total ? <Pill tone="success">Paid</Pill> : <Pill tone="warning">Due {money(s.total - s.paid)}</Pill>}
                </TableCell>
                <TableCell className="text-right">
                  <Button asChild variant="ghost" size="sm">
                    <Link to="/invoices/$saleId" params={{ saleId: s.id }}>
                      <FileText className="size-4" /> Invoice
                    </Link>
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <Pager page={page} pageSize={PAGE_SIZE} count={data.count} onPage={(p) => void navigate({ to: ".", search: { page: p } })} />
      </Panel>
    </div>
  );
}
