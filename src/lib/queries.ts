import { queryOptions } from "@tanstack/react-query";
import { addDays, subDays } from "date-fns";
import { offlineDb as supabase } from "@/lib/offline-db";
import { isoDay, timeZone } from "@/lib/format";

export const PAGE_SIZE = 25;

export type MedicineStock = {
  id: string;
  name: string;
  generic_name: string;
  brand: string;
  category_id: string | null;
  category_name: string | null;
  barcode: string | null;
  purchase_price: number;
  selling_price: number;
  description: string;
  reorder_level: number;
  stock: number;
  expired_qty: number;
  nearest_expiry: string | null;
  stock_value: number;
  is_low: boolean;
};

export type Balance = {
  id: string;
  name: string;
  contact_person?: string;
  phone: string;
  email: string;
  address: string;
  total_purchased: number;
  total_paid: number;
  due: number;
};

export type DashboardStats = {
  total_medicines: number;
  today_sales: number;
  month_revenue: number;
  low_stock: number;
  expired: number;
  expiring_soon: number;
};

type Res<T> = { data: T | null; error: { message: string } | null };

function ok<T>(res: Res<T>): T {
  if (res.error) throw new Error(friendly(res.error.message));
  return res.data as T;
}

export function friendly(message: string): string {
  if (/foreign key/i.test(message))
    return "This can't be deleted because it is already used in sales, purchases or stock.";
  if (/duplicate key/i.test(message)) return "That name or barcode is already in use.";
  if (/row-level security|permission denied/i.test(message))
    return "You don't have access to do that.";
  return message;
}

/** Strips characters that have a meaning in list filters. */
function clean(q: string): string {
  return q.replace(/[,()%*\\"]/g, " ").trim();
}

export const statsQuery = () =>
  queryOptions({
    queryKey: ["stats"],
    queryFn: async () =>
      ok(await supabase.rpc("dashboard_stats", { _tz: timeZone() })) as unknown as DashboardStats,
  });

export const dashboardQuery = () =>
  queryOptions({
    queryKey: ["dashboard"],
    queryFn: async () => {
      const today = new Date();
      const [stats, chart, sales, purchases, low, expiring] = await Promise.all([
        supabase.rpc("dashboard_stats", { _tz: timeZone() }),
        supabase.rpc("sales_by_day", {
          _from: isoDay(subDays(today, 29)),
          _to: isoDay(today),
          _tz: timeZone(),
        }),
        supabase
          .from("sales")
          .select("id, invoice_no, total, created_at, customers(name)")
          .order("created_at", { ascending: false })
          .limit(6),
        supabase
          .from("purchases")
          .select("id, invoice_no, total, created_at, suppliers(name)")
          .order("created_at", { ascending: false })
          .limit(6),
        supabase
          .from("medicine_stock")
          .select("*")
          .eq("is_low", true)
          .order("stock")
          .order("id")
          .limit(4),
        supabase
          .from("batches")
          .select("id, batch_number, expiry_date, quantity, medicines(name)")
          .gt("quantity", 0)
          .lte("expiry_date", isoDay(addDays(today, 60)))
          .order("expiry_date")
          .limit(3),
      ]);
      return {
        stats: ok(stats) as unknown as DashboardStats,
        chart: ok(chart),
        sales: ok(sales),
        // Salesmen cannot see purchases; the list is simply empty for them.
        purchases: purchases.data ?? [],
        low: ok(low) as unknown as MedicineStock[],
        expiring: ok(expiring),
      };
    },
  });

export const medicinesQuery = (q: string, page: number, pageSize = PAGE_SIZE) =>
  queryOptions({
    queryKey: ["medicines", q, page, pageSize],
    queryFn: async () => {
      let req = supabase
        .from("medicine_stock")
        .select("*", { count: "exact" })
        .order("name")
        .order("id")
        .range((page - 1) * pageSize, page * pageSize - 1);
      const s = clean(q);
      if (s)
        req = req.or(
          `name.ilike.%${s}%,generic_name.ilike.%${s}%,brand.ilike.%${s}%,barcode.ilike.%${s}%`,
        );
      const { data, error, count } = await req;
      if (error) throw new Error(friendly(error.message));
      return { rows: (data ?? []) as unknown as MedicineStock[], count: count ?? 0 };
    },
  });

export async function findByBarcode(code: string): Promise<MedicineStock | null> {
  const res = await supabase.from("medicine_stock").select("*").eq("barcode", code).maybeSingle();
  return ok(res) as unknown as MedicineStock | null;
}

export const categoriesQuery = () =>
  queryOptions({
    queryKey: ["categories"],
    queryFn: async () =>
      ok(await supabase.from("categories").select("id, name, medicines(count)").order("name")),
  });

export type BatchFilter = "all" | "expiring" | "expired";

export const batchesQuery = (filter: BatchFilter) =>
  queryOptions({
    queryKey: ["batches", filter],
    queryFn: async () => {
      const today = isoDay(new Date());
      let req = supabase
        .from("batches")
        .select("id, batch_number, expiry_date, quantity, unit_cost, medicine_id, medicines(name, generic_name)")
        .gt("quantity", 0)
        .order("expiry_date")
        .order("id")
        .limit(500);
      if (filter === "expired") req = req.lt("expiry_date", today);
      if (filter === "expiring")
        req = req.gte("expiry_date", today).lte("expiry_date", isoDay(addDays(new Date(), 90)));
      return ok(await req);
    },
  });

export const lowStockQuery = () =>
  queryOptions({
    queryKey: ["low-stock"],
    queryFn: async () =>
      ok(
        await supabase
          .from("medicine_stock")
          .select("*")
          .eq("is_low", true)
          .order("stock")
          .order("id")
          .limit(500),
      ) as unknown as MedicineStock[],
  });

export const movementsQuery = () =>
  queryOptions({
    queryKey: ["movements"],
    queryFn: async () =>
      ok(
        await supabase
          .from("stock_movements")
          .select("id, type, quantity, reason, created_by_name, created_at, medicines(name), batches(batch_number)")
          .order("created_at", { ascending: false })
          .limit(200),
      ),
  });

export const suppliersQuery = () =>
  queryOptions({
    queryKey: ["suppliers"],
    queryFn: async () =>
      ok(await supabase.from("supplier_balances").select("*").order("name").limit(1000)) as unknown as Balance[],
  });

export const supplierHistoryQuery = (id: string) =>
  queryOptions({
    queryKey: ["supplier-history", id],
    queryFn: async () => {
      const [purchases, payments] = await Promise.all([
        supabase
          .from("purchases")
          .select("id, invoice_no, status, total, returned_total, created_at")
          .eq("supplier_id", id)
          .order("created_at", { ascending: false })
          .limit(100),
        supabase
          .from("supplier_payments")
          .select("id, amount, note, created_at")
          .eq("supplier_id", id)
          .order("created_at", { ascending: false })
          .limit(100),
      ]);
      return { purchases: ok(purchases), payments: ok(payments) };
    },
  });

export const purchasesQuery = () =>
  queryOptions({
    queryKey: ["purchases"],
    queryFn: async () =>
      ok(
        await supabase
          .from("purchases")
          .select("id, invoice_no, status, total, returned_total, created_at, created_by_name, suppliers(name)")
          .order("created_at", { ascending: false })
          .limit(300),
      ),
  });

export type PurchaseInvoice = {
  id: string;
  invoice_no: number;
  status: string;
  total: number;
  returned_total: number;
  notes: string;
  created_at: string;
  suppliers: { name: string; phone: string; address: string } | null;
  purchase_items: Array<{
    id: string;
    batch_number: string;
    expiry_date: string;
    quantity: number;
    unit_cost: number;
    returned_qty: number;
    medicines: { name: string } | null;
  }>;
};

export const purchaseQuery = (id: string) =>
  queryOptions({
    queryKey: ["purchase", id],
    queryFn: async () =>
      ok(
        await supabase
          .from("purchases")
          .select(
            "*, suppliers(name, phone, address), purchase_items(id, batch_number, expiry_date, quantity, unit_cost, returned_qty, medicines(name))",
          )
          .eq("id", id)
          .maybeSingle(),
      ) as unknown as PurchaseInvoice | null,
  });

export const customersQuery = (q: string) =>
  queryOptions({
    queryKey: ["customers", q],
    queryFn: async () => {
      let req = supabase.from("customer_balances").select("*").order("name").order("id").limit(300);
      const s = clean(q);
      if (s) req = req.or(`name.ilike.%${s}%,phone.ilike.%${s}%`);
      return ok(await req) as unknown as Balance[];
    },
  });

export const customerHistoryQuery = (id: string) =>
  queryOptions({
    queryKey: ["customer-history", id],
    queryFn: async () => {
      const [sales, payments] = await Promise.all([
        supabase
          .from("sales")
          .select("id, invoice_no, total, paid, created_at")
          .eq("customer_id", id)
          .order("created_at", { ascending: false })
          .limit(100),
        supabase
          .from("customer_payments")
          .select("id, amount, note, created_at")
          .eq("customer_id", id)
          .order("created_at", { ascending: false })
          .limit(100),
      ]);
      return { sales: ok(sales), payments: ok(payments) };
    },
  });

export const salesQuery = (page: number) =>
  queryOptions({
    queryKey: ["sales", page],
    queryFn: async () => {
      const { data, error, count } = await supabase
        .from("sales")
        .select("id, invoice_no, subtotal, discount, total, paid, created_at, created_by_name, customers(name)", {
          count: "exact",
        })
        .order("created_at", { ascending: false })
        .order("id")
        .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
      if (error) throw new Error(friendly(error.message));
      return { rows: data ?? [], count: count ?? 0 };
    },
  });

export type SaleInvoice = {
  id: string;
  invoice_no: number;
  subtotal: number;
  discount: number;
  total: number;
  paid: number;
  created_at: string;
  created_by_name: string;
  customers: { name: string; phone: string; address: string } | null;
  sale_items: Array<{
    id: string;
    medicine_id: string;
    quantity: number;
    unit_price: number;
    discount: number;
    medicines: { name: string } | null;
    batches: { batch_number: string } | null;
  }>;
};

export const saleQuery = (id: string) =>
  queryOptions({
    queryKey: ["sale", id],
    queryFn: async () =>
      ok(
        await supabase
          .from("sales")
          .select(
            "*, customers(name, phone, address), sale_items(id, medicine_id, quantity, unit_price, discount, medicines(name), batches(batch_number))",
          )
          .eq("id", id)
          .maybeSingle(),
      ) as unknown as SaleInvoice | null,
  });

export const usersQuery = () =>
  queryOptions({
    queryKey: ["users"],
    queryFn: async () => {
      const [profiles, roles, logs] = await Promise.all([
        supabase.from("profiles").select("id, full_name, email, created_at").order("created_at").limit(1000),
        supabase.from("user_roles").select("user_id, role").limit(1000),
        supabase
          .from("activity_logs")
          .select("id, user_name, action, details, created_at")
          .order("created_at", { ascending: false })
          .limit(200),
      ]);
      const roleMap = new Map(ok(roles).map((r) => [r.user_id, r.role]));
      return {
        users: ok(profiles).map((p) => ({ ...p, role: roleMap.get(p.id) ?? null })),
        logs: ok(logs),
      };
    },
  });

export const reportsQuery = (from: string, to: string) =>
  queryOptions({
    queryKey: ["reports", from, to],
    queryFn: async () => {
      const [sales, purchases, stock, expiry] = await Promise.all([
        supabase.rpc("sales_by_day", { _from: from, _to: to, _tz: timeZone() }),
        supabase.rpc("purchases_by_day", { _from: from, _to: to, _tz: timeZone() }),
        supabase
          .from("medicine_stock")
          .select("*")
          .order("stock_value", { ascending: false })
          .order("id")
          .limit(1000),
        supabase
          .from("batches")
          .select("id, batch_number, expiry_date, quantity, unit_cost, medicines(name)")
          .gt("quantity", 0)
          .lte("expiry_date", isoDay(addDays(new Date(), 90)))
          .order("expiry_date")
          .limit(1000),
      ]);
      return {
        sales: ok(sales),
        purchases: ok(purchases),
        stock: ok(stock) as unknown as MedicineStock[],
        expiry: ok(expiry),
      };
    },
  });
