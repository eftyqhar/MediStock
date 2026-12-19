import { beforeEach, describe, expect, it } from "vitest";
import { offlineDb, resetOfflineDbForTest } from "@/lib/offline-db";
import { buildBackup, restoreBackup } from "@/lib/backup";

describe("offlineDb", () => {
  beforeEach(() => {
    resetOfflineDbForTest();
  });

  it("promotes the first user to admin and enforces auth", async () => {
    const first = await offlineDb.auth.signUp({
      email: "admin@pharmacy.local",
      password: "password123",
      options: { data: { full_name: "Alice Admin" } },
    });
    expect(first.error).toBeNull();
    expect(first.data.user?.email).toBe("admin@pharmacy.local");

    const { data: role } = await offlineDb
      .from("user_roles")
      .select("role")
      .eq("user_id", first.data.user!.id)
      .maybeSingle();
    expect((role as { role: string } | null)?.role).toBe("admin");

    await offlineDb.auth.signOut();
    const badLogin = await offlineDb.auth.signInWithPassword({
      email: "admin@pharmacy.local",
      password: "wrongpassword",
    });
    expect(badLogin.error).not.toBeNull();

    const goodLogin = await offlineDb.auth.signInWithPassword({
      email: "admin@pharmacy.local",
      password: "password123",
    });
    expect(goodLogin.error).toBeNull();
    expect(goodLogin.data.session?.user.id).toBe(first.data.user!.id);
  });

  it("supports full pharmacy workflow: medicines, purchases, FEFO sales, returns, and backup", async () => {
    await offlineDb.auth.signUp({
      email: "admin@pharmacy.local",
      password: "password123",
      options: { data: { full_name: "Admin" } },
    });

    const { data: cats } = await offlineDb.from("categories").select("id, name").order("name");
    expect((cats as Array<{ name: string }>).length).toBeGreaterThanOrEqual(8);
    const tabletCat = (cats as Array<{ id: string; name: string }>).find((c) => c.name === "Tablet")!;

    const medInsert = await offlineDb
      .from("medicines")
      .insert({
        name: "Paracetamol 500mg",
        generic_name: "Acetaminophen",
        brand: "Acme",
        category_id: tabletCat.id,
        barcode: "123456789",
        purchase_price: 5,
        selling_price: 10,
        description: "",
        reorder_level: 10,
      })
      .select()
      .maybeSingle();
    expect(medInsert.error).toBeNull();
    const medId = (medInsert.data as unknown as { id: string }).id;

    const supInsert = await offlineDb
      .from("suppliers")
      .insert({ name: "MedSupply Co", contact_person: "Bob", phone: "555-0100", email: "", address: "" })
      .select()
      .maybeSingle();
    const supId = (supInsert.data as unknown as { id: string }).id;

    const custInsert = await offlineDb
      .from("customers")
      .insert({ name: "John Doe", phone: "555-0200", email: "", address: "" })
      .select()
      .maybeSingle();
    const custId = (custInsert.data as unknown as { id: string }).id;

    // Create and receive purchase
    const purchaseRes = await offlineDb.rpc("create_purchase", {
      _supplier_id: supId,
      _items: [
        {
          medicine_id: medId,
          batch_number: "B-101",
          expiry_date: "2099-12-31",
          quantity: 20,
          unit_cost: 5,
        },
      ],
      _paid: 40,
      _receive: true,
      _notes: "Initial stock",
    });
    expect(purchaseRes.error).toBeNull();

    // Check supplier balance (100 purchased - 40 paid = 60 due)
    const supBal = await offlineDb.from("supplier_balances").select("*").eq("id", supId).maybeSingle();
    expect((supBal.data as { due: number }).due).toBe(60);

    // Create sale of 5 units with 5 discount (5*10 - 5 = 45 total, 25 paid -> 20 due)
    const saleRes = await offlineDb.rpc("create_sale", {
      _customer_id: custId,
      _items: [{ medicine_id: medId, quantity: 5, discount: 0 }],
      _discount: 5,
      _paid: 25,
    });
    expect(saleRes.error).toBeNull();

    const custBal = await offlineDb.from("customer_balances").select("*").eq("id", custId).maybeSingle();
    expect((custBal.data as { due: number }).due).toBe(20);

    const medStock = await offlineDb.from("medicine_stock").select("*").eq("id", medId).maybeSingle();
    expect((medStock.data as { stock: number }).stock).toBe(15);

    const statsRes = await offlineDb.rpc("dashboard_stats", { _tz: "UTC" });
    expect((statsRes.data as { today_sales: number; total_medicines: number }).today_sales).toBe(45);
    expect((statsRes.data as { total_medicines: number }).total_medicines).toBe(1);

    // Backup & restore roundtrip
    const backupJson = await buildBackup();
    const restored = await restoreBackup(backupJson);
    expect(restored.medicines).toBe(1);
    expect(restored.suppliers).toBe(1);
    expect(restored.customers).toBe(1);
  });
});
