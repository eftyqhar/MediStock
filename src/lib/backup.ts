import { z } from "zod";
import { offlineDb as supabase } from "@/lib/offline-db";

const TABLES = [
  "categories",
  "medicines",
  "batches",
  "suppliers",
  "customers",
  "purchases",
  "purchase_items",
  "supplier_payments",
  "sales",
  "sale_items",
  "customer_payments",
  "stock_movements",
] as const;

async function readAll(table: (typeof TABLES)[number]): Promise<unknown[]> {
  const rows: unknown[] = [];
  for (let from = 0; ; from += 1000) {
    // Every table has an id column, so one cast keeps this loop simple.
    const { data, error } = await supabase
      .from(table as "categories")
      .select("*")
      .order("id")
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}

/** Reads every pharmacy record the signed-in person may see and returns it as one file's content. */
export async function buildBackup(): Promise<string> {
  const data: Record<string, unknown[]> = {};
  for (const table of TABLES) data[table] = await readAll(table);
  return JSON.stringify({ app: "MediStock", version: 1, created_at: new Date().toISOString(), data });
}

const id = z.string().uuid();
const text = z.string().max(1000);
const backupSchema = z.object({
  app: z.literal("MediStock"),
  data: z.object({
    categories: z.array(z.object({ id, name: text.min(1) })).default([]),
    medicines: z
      .array(
        z.object({
          id,
          name: text.min(1),
          generic_name: text,
          brand: text,
          category_id: id.nullable(),
          barcode: text.nullable(),
          purchase_price: z.number().min(0),
          selling_price: z.number().min(0),
          description: text,
          reorder_level: z.number().int().min(0),
        }),
      )
      .default([]),
    suppliers: z
      .array(z.object({ id, name: text.min(1), contact_person: text, phone: text, email: text, address: text }))
      .default([]),
    customers: z.array(z.object({ id, name: text.min(1), phone: text, email: text, address: text })).default([]),
  }),
});

function chunks<T>(rows: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += 500) out.push(rows.slice(i, i + 500));
  return out;
}

/**
 * Restores the lists from a backup file: categories, medicines, suppliers and customers.
 * Existing entries are updated, missing ones are added, nothing is deleted.
 */
export async function restoreBackup(fileText: string) {
  let json: unknown;
  try {
    json = JSON.parse(fileText);
  } catch {
    throw new Error("This file is not a MediStock backup.");
  }
  const parsed = backupSchema.safeParse(json);
  if (!parsed.success) throw new Error("This file is not a valid MediStock backup.");
  const { categories, medicines, suppliers, customers } = parsed.data.data;

  for (const part of chunks(categories)) {
    const { error } = await supabase.from("categories").upsert(part, { onConflict: "id" });
    if (error) throw new Error(error.message);
  }
  for (const part of chunks(medicines)) {
    const { error } = await supabase.from("medicines").upsert(part, { onConflict: "id" });
    if (error) throw new Error(error.message);
  }
  for (const part of chunks(suppliers)) {
    const { error } = await supabase.from("suppliers").upsert(part, { onConflict: "id" });
    if (error) throw new Error(error.message);
  }
  for (const part of chunks(customers)) {
    const { error } = await supabase.from("customers").upsert(part, { onConflict: "id" });
    if (error) throw new Error(error.message);
  }
  return {
    categories: categories.length,
    medicines: medicines.length,
    suppliers: suppliers.length,
    customers: customers.length,
  };
}
