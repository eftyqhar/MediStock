import { addDays, eachDayOfInterval, format, parseISO } from "date-fns";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

// ============================================================================
// Types
// ============================================================================

export type AppRole = "admin" | "pharmacist" | "salesman";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

type AuthUserRecord = {
  id: string;
  email: string;
  password_hash: string;
  full_name: string;
  created_at: string;
};

type AuthSession = {
  user: {
    id: string;
    email: string;
    user_metadata: { full_name: string };
  };
};

type AuthEvent = "SIGNED_IN" | "SIGNED_OUT" | "USER_UPDATED";
type AuthListener = (event: AuthEvent, session: AuthSession | null) => void;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type QueryResult<T = any> = {
  data: T | null;
  error: { message: string } | null;
  count?: number | null;
};

const STORE_NAMES = [
  "profiles",
  "user_roles",
  "activity_logs",
  "categories",
  "medicines",
  "batches",
  "stock_movements",
  "suppliers",
  "purchases",
  "purchase_items",
  "supplier_payments",
  "customers",
  "sales",
  "sale_items",
  "customer_payments",
  "auth_users",
  "_meta",
] as const;

type StoreName = (typeof STORE_NAMES)[number];

const DEFAULT_CATEGORIES = [
  "Tablet",
  "Capsule",
  "Syrup",
  "Injection",
  "Ointment",
  "Drops",
  "Inhaler",
  "Supplement",
];

// ============================================================================
// Helpers
// ============================================================================

function uuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function nowIso(): string {
  return new Date().toISOString();
}

function localDay(date: Date = new Date()): string {
  return format(date, "yyyy-MM-dd");
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function num(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function sha256Hex(ascii: string): string {
  const bytes = new TextEncoder().encode(ascii);
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const H = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);

  const w = new Int32Array(64);
  const rotr = (n: number, x: number) => (x >>> n) | (x << (32 - n));

  for (let i = 0; i < paddedLen; i += 64) {
    for (let t = 0; t < 16; t++) w[t] = view.getInt32(i + t * 4, false);
    for (let t = 16; t < 64; t++) {
      const s0 = rotr(7, w[t - 15]!) ^ rotr(18, w[t - 15]!) ^ (w[t - 15]! >>> 3);
      const s1 = rotr(17, w[t - 2]!) ^ rotr(19, w[t - 2]!) ^ (w[t - 2]! >>> 10);
      w[t] = (w[t - 16]! + s0 + w[t - 7]! + s1) | 0;
    }
    let [a, b, c, d, e, f, g, h] = H as [number, number, number, number, number, number, number, number];
    for (let t = 0; t < 64; t++) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[t]! + w[t]!) | 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) | 0;
      h = g; g = f; f = e; e = (d + temp1) | 0;
      d = c; c = b; b = a; a = (temp1 + temp2) | 0;
    }
    H[0] = (H[0]! + a) | 0; H[1] = (H[1]! + b) | 0; H[2] = (H[2]! + c) | 0; H[3] = (H[3]! + d) | 0;
    H[4] = (H[4]! + e) | 0; H[5] = (H[5]! + f) | 0; H[6] = (H[6]! + g) | 0; H[7] = (H[7]! + h) | 0;
  }
  return H.map((x) => (x >>> 0).toString(16).padStart(8, "0")).join("");
}

async function hashPassword(password: string, salt: string): Promise<string> {
  const input = `${salt}:${password}`;
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const buf = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest("SHA-256", buf);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  return sha256Hex(input);
}

// ============================================================================
// IndexedDB Persistence Layer (with in-memory cache + test fallback)
// ============================================================================

const DB_NAME = "medistock_offline_v1";
const DB_VERSION = 1;

let memoryDb: Record<StoreName, Row[]> | null = null;
let initPromise: Promise<Record<StoreName, Row[]>> | null = null;
let idbInstance: IDBDatabase | null = null;
let persistQueue: Promise<void> = Promise.resolve();

function createEmptyDb(): Record<StoreName, Row[]> {
  const db = {} as Record<StoreName, Row[]>;
  for (const name of STORE_NAMES) db[name] = [];
  return db;
}

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of STORE_NAMES) {
        if (!db.objectStoreNames.contains(name)) {
          db.createObjectStore(name, { keyPath: "id" });
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Failed to open offline database"));
  });
}

function readAllFromStore(db: IDBDatabase, storeName: StoreName): Promise<Row[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, "readonly");
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve((req.result as Row[]) ?? []);
    req.onerror = () => reject(req.error ?? new Error(`Failed reading ${storeName}`));
  });
}

function writeStoresToIdb(db: IDBDatabase, stores: StoreName[], snapshot: Record<StoreName, Row[]>): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, "readwrite");
    for (const storeName of stores) {
      const store = tx.objectStore(storeName);
      store.clear();
      for (const row of snapshot[storeName]) {
        store.put(row);
      }
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Failed writing to offline database"));
  });
}

function canUseFileApi(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof fetch === "function" &&
    typeof window.location?.origin === "string" &&
    window.location.origin.startsWith("http")
  );
}

async function fetchFileDb(): Promise<Record<StoreName, Row[]> | null> {
  if (!canUseFileApi()) return null;
  try {
    const res = await fetch("/api/offline-db", { cache: "no-store" });
    if (!res.ok) return null;
    const json = (await res.json()) as { exists?: boolean; data?: Partial<Record<StoreName, Row[]>> | null };
    if (!json.exists || !json.data) return null;
    const out = createEmptyDb();
    for (const name of STORE_NAMES) {
      const rows = json.data[name];
      if (Array.isArray(rows)) out[name] = rows;
    }
    return out;
  } catch {
    return null;
  }
}

let fileApiAvailable = false;

async function saveFileDb(stores: Record<string, Row[]>): Promise<void> {
  if (!canUseFileApi()) return;
  try {
    await fetch("/api/offline-db", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stores }),
    });
  } catch {
    // Fallback to IndexedDB only if local server endpoint is unavailable
  }
}

async function ensureDb(): Promise<Record<StoreName, Row[]>> {
  if (memoryDb) return memoryDb;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    let db = createEmptyDb();
    const fileData = await fetchFileDb();

    if (fileData) {
      fileApiAvailable = true;
      db = fileData;
    } else {
      const hasIdb = typeof indexedDB !== "undefined";
      if (hasIdb) {
        idbInstance = await openIdb();
        const loaded = await Promise.all(STORE_NAMES.map((name) => readAllFromStore(idbInstance!, name)));
        STORE_NAMES.forEach((name, idx) => {
          db[name] = loaded[idx] ?? [];
        });
      }
    }

    const meta = db._meta.find((m) => m.id === "state");
    if (!meta) {
      const now = nowIso();
      db._meta.push({
        id: "state",
        initialized: true,
        sales_invoice_no: 1000,
        purchases_invoice_no: 1000,
        session_user_id: null,
      });
      for (const catName of DEFAULT_CATEGORIES) {
        db.categories.push({ id: uuid(), name: catName, created_at: now });
      }
      if (idbInstance) {
        await writeStoresToIdb(idbInstance, ["_meta", "categories"], db);
      }
    }

    if (!fileData && canUseFileApi()) {
      fileApiAvailable = true;
      await saveFileDb(db);
    }

    memoryDb = db;
    return db;
  })();

  return initPromise;
}

function persist(stores: StoreName[]): Promise<void> {
  if (!memoryDb) return Promise.resolve();
  const dirtySnapshot = {} as Record<StoreName, Row[]>;
  for (const s of stores) {
    dirtySnapshot[s] = memoryDb[s].map((r) => ({ ...r }));
  }
  persistQueue = persistQueue.then(async () => {
    if (fileApiAvailable) {
      await saveFileDb(dirtySnapshot);
    } else if (idbInstance) {
      await writeStoresToIdb(idbInstance, stores, dirtySnapshot);
    }
  });
  return persistQueue;
}

/** Resets the in-memory database (for unit tests). */
export function resetOfflineDbForTest(): void {
  memoryDb = null;
  initPromise = null;
}

// ============================================================================
// Auth State & Helpers
// ============================================================================

const authListeners = new Set<AuthListener>();

function emitAuth(event: AuthEvent, session: AuthSession | null) {
  for (const fn of authListeners) {
    try {
      fn(event, session);
    } catch {
      // Ignore listener errors
    }
  }
}

function getMetaState(db: Record<StoreName, Row[]>): Row {
  let state = db._meta.find((m) => m.id === "state");
  if (!state) {
    state = { id: "state", initialized: true, sales_invoice_no: 1000, purchases_invoice_no: 1000, session_user_id: null };
    db._meta.push(state);
  }
  return state;
}

function currentUserId(db: Record<StoreName, Row[]>): string | null {
  const state = getMetaState(db);
  return typeof state.session_user_id === "string" ? state.session_user_id : null;
}

function buildSession(db: Record<StoreName, Row[]>, userId: string | null): AuthSession | null {
  if (!userId) return null;
  const user = db.auth_users.find((u) => u.id === userId) as AuthUserRecord | undefined;
  if (!user) return null;
  const profile = db.profiles.find((p) => p.id === userId);
  return {
    user: {
      id: user.id,
      email: user.email,
      user_metadata: { full_name: String(profile?.full_name ?? user.full_name ?? "") },
    },
  };
}

function getUserRole(db: Record<StoreName, Row[]>, userId: string | null): AppRole | null {
  if (!userId) return null;
  const row = db.user_roles.find((r) => r.user_id === userId);
  return (row?.role as AppRole) ?? null;
}

function isStaff(db: Record<StoreName, Row[]>, userId: string | null): boolean {
  return getUserRole(db, userId) !== null;
}

function canManage(db: Record<StoreName, Row[]>, userId: string | null): boolean {
  const r = getUserRole(db, userId);
  return r === "admin" || r === "pharmacist";
}

function isAdmin(db: Record<StoreName, Row[]>, userId: string | null): boolean {
  return getUserRole(db, userId) === "admin";
}

function getUserName(db: Record<StoreName, Row[]>, userId: string | null): string {
  if (!userId) return "System";
  const p = db.profiles.find((r) => r.id === userId);
  const full = String(p?.full_name ?? "").trim();
  if (full) return full;
  const email = String(p?.email ?? "").trim();
  return email || "System";
}

function addActivityLog(db: Record<StoreName, Row[]>, userId: string | null, action: string, details: string) {
  db.activity_logs.push({
    id: uuid(),
    user_id: userId,
    user_name: getUserName(db, userId),
    action,
    details,
    created_at: nowIso(),
  });
}

function nextInvoiceNo(db: Record<StoreName, Row[]>, key: "sales_invoice_no" | "purchases_invoice_no"): number {
  const state = getMetaState(db);
  const next = num(state[key], 1000) + 1;
  state[key] = next;
  return next;
}

// ============================================================================
// Computed Views
// ============================================================================

function computeMedicineStock(db: Record<StoreName, Row[]>): Row[] {
  const today = localDay();
  const catMap = new Map(db.categories.map((c) => [c.id as string, String(c.name ?? "")]));

  return db.medicines.map((m) => {
    const batches = db.batches.filter((b) => b.medicine_id === m.id);
    let stock = 0;
    let expired_qty = 0;
    let nearest_expiry: string | null = null;
    let stock_value = 0;

    for (const b of batches) {
      const qty = num(b.quantity, 0);
      const exp = String(b.expiry_date ?? "");
      const cost = num(b.unit_cost, 0);
      if (exp >= today) {
        stock += qty;
        stock_value += qty * cost;
        if (qty > 0 && (!nearest_expiry || exp < nearest_expiry)) {
          nearest_expiry = exp;
        }
      } else {
        expired_qty += qty;
      }
    }

    const reorder = num(m.reorder_level, 0);
    return {
      id: m.id,
      name: m.name,
      generic_name: m.generic_name ?? "",
      brand: m.brand ?? "",
      category_id: m.category_id ?? null,
      category_name: m.category_id ? (catMap.get(m.category_id as string) ?? null) : null,
      barcode: m.barcode ?? null,
      purchase_price: num(m.purchase_price, 0),
      selling_price: num(m.selling_price, 0),
      description: m.description ?? "",
      reorder_level: reorder,
      created_at: m.created_at,
      stock,
      expired_qty,
      nearest_expiry,
      stock_value: round2(stock_value),
      is_low: stock <= reorder,
    };
  });
}

function computeSupplierBalances(db: Record<StoreName, Row[]>): Row[] {
  return db.suppliers.map((s) => {
    const purchased = db.purchases
      .filter((p) => p.supplier_id === s.id && p.status === "received")
      .reduce((sum, p) => sum + num(p.total) - num(p.returned_total), 0);
    const paid = db.supplier_payments
      .filter((pay) => pay.supplier_id === s.id)
      .reduce((sum, pay) => sum + num(pay.amount), 0);

    return {
      ...s,
      total_purchased: round2(purchased),
      total_paid: round2(paid),
      due: round2(purchased - paid),
    };
  });
}

function computeCustomerBalances(db: Record<StoreName, Row[]>): Row[] {
  return db.customers.map((c) => {
    const bought = db.sales
      .filter((s) => s.customer_id === c.id)
      .reduce((sum, s) => sum + num(s.total), 0);
    const paid = db.customer_payments
      .filter((pay) => pay.customer_id === c.id)
      .reduce((sum, pay) => sum + num(pay.amount), 0);

    return {
      ...c,
      total_purchased: round2(bought),
      total_paid: round2(paid),
      due: round2(bought - paid),
    };
  });
}

// ============================================================================
// Relational Joins for .select(...)
// ============================================================================

function enrichRows(db: Record<StoreName, Row[]>, table: string, rows: Row[], selectStr: string): Row[] {
  if (!selectStr || selectStr === "*") return rows.map((r) => ({ ...r }));

  const medMap = new Map(db.medicines.map((m) => [m.id as string, m]));
  const batchMap = new Map(db.batches.map((b) => [b.id as string, b]));
  const custMap = new Map(db.customers.map((c) => [c.id as string, c]));
  const supMap = new Map(db.suppliers.map((s) => [s.id as string, s]));

  return rows.map((row) => {
    const out: Row = { ...row };

    if (table === "categories" && selectStr.includes("medicines(count)")) {
      const count = db.medicines.filter((m) => m.category_id === row.id).length;
      out.medicines = [{ count }];
    }

    if (table === "batches" && selectStr.includes("medicines(")) {
      const m = medMap.get(row.medicine_id as string);
      out.medicines = m ? { name: m.name, generic_name: m.generic_name ?? "" } : null;
    }

    if (table === "stock_movements") {
      if (selectStr.includes("medicines(")) {
        const m = medMap.get(row.medicine_id as string);
        out.medicines = m ? { name: m.name } : null;
      }
      if (selectStr.includes("batches(")) {
        const b = batchMap.get(row.batch_id as string);
        out.batches = b ? { batch_number: b.batch_number } : null;
      }
    }

    if (table === "sales") {
      if (selectStr.includes("customers(")) {
        const c = row.customer_id ? custMap.get(row.customer_id as string) : undefined;
        out.customers = c ? { name: c.name, phone: c.phone ?? "", address: c.address ?? "" } : null;
      }
      if (selectStr.includes("sale_items(")) {
        out.sale_items = db.sale_items
          .filter((si) => si.sale_id === row.id)
          .map((si) => {
            const m = medMap.get(si.medicine_id as string);
            const b = batchMap.get(si.batch_id as string);
            return {
              ...si,
              medicines: m ? { name: m.name } : null,
              batches: b ? { batch_number: b.batch_number } : null,
            };
          });
      }
    }

    if (table === "purchases") {
      if (selectStr.includes("suppliers(")) {
        const s = row.supplier_id ? supMap.get(row.supplier_id as string) : undefined;
        out.suppliers = s ? { name: s.name, phone: s.phone ?? "", address: s.address ?? "" } : null;
      }
      if (selectStr.includes("purchase_items(")) {
        out.purchase_items = db.purchase_items
          .filter((pi) => pi.purchase_id === row.id)
          .map((pi) => {
            const m = medMap.get(pi.medicine_id as string);
            return {
              ...pi,
              medicines: m ? { name: m.name } : null,
            };
          });
      }
    }

    return out;
  });
}

// ============================================================================
// Filter & Sort Engine
// ============================================================================

type FilterFn = (row: Row) => boolean;
type OrderSpec = { col: string; ascending: boolean };

function compareValues(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === null || a === undefined) return 1;
  if (b === null || b === undefined) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b));
}

function parseOrFilter(expr: string): FilterFn {
  const parts = expr.split(",").map((p) => p.trim()).filter(Boolean);
  const matchers: FilterFn[] = parts.map((part) => {
    const m = /^([^.]+)\.ilike\.%(.*)%$/i.exec(part);
    if (m) {
      const col = m[1] ?? "";
      const needle = (m[2] ?? "").toLowerCase();
      return (row) => String(row[col] ?? "").toLowerCase().includes(needle);
    }
    const eqMatch = /^([^.]+)\.eq\.(.*)$/i.exec(part);
    if (eqMatch) {
      const col = eqMatch[1] ?? "";
      const val = eqMatch[2] ?? "";
      return (row) => String(row[col] ?? "") === val;
    }
    return () => true;
  });
  return (row) => matchers.some((fn) => fn(row));
}

// ============================================================================
// Query Builder
// ============================================================================

class OfflineQueryBuilder implements PromiseLike<QueryResult<any>> {
  private table: string;
  private op: "select" | "insert" | "update" | "upsert" | "delete" = "select";
  private selectCols = "*";
  private countMode: "exact" | null = null;
  private payload: Row | Row[] | null = null;
  private onConflictCol = "id";
  private filters: FilterFn[] = [];
  private orders: OrderSpec[] = [];
  private limitVal: number | null = null;
  private rangeVal: [number, number] | null = null;
  private singleMode = false;

  constructor(table: string) {
    this.table = table;
  }

  select(columns = "*", opts?: { count?: "exact" }) {
    if (this.op === "select") {
      this.selectCols = columns;
      this.countMode = opts?.count ?? null;
    }
    return this;
  }

  insert(values: Row | Row[]) {
    this.op = "insert";
    this.payload = values;
    return this;
  }

  update(values: Row) {
    this.op = "update";
    this.payload = values;
    return this;
  }

  upsert(values: Row | Row[], opts?: { onConflict?: string }) {
    this.op = "upsert";
    this.payload = values;
    this.onConflictCol = opts?.onConflict ?? "id";
    return this;
  }

  delete() {
    this.op = "delete";
    return this;
  }

  eq(col: string, val: unknown) {
    this.filters.push((r) => r[col] === val);
    return this;
  }

  gt(col: string, val: unknown) {
    this.filters.push((r) => num(r[col]) > num(val));
    return this;
  }

  gte(col: string, val: unknown) {
    this.filters.push((r) => String(r[col] ?? "") >= String(val ?? ""));
    return this;
  }

  lt(col: string, val: unknown) {
    this.filters.push((r) => String(r[col] ?? "") < String(val ?? ""));
    return this;
  }

  lte(col: string, val: unknown) {
    this.filters.push((r) => String(r[col] ?? "") <= String(val ?? ""));
    return this;
  }

  or(expr: string) {
    this.filters.push(parseOrFilter(expr));
    return this;
  }

  order(col: string, opts?: { ascending?: boolean }) {
    this.orders.push({ col, ascending: opts?.ascending ?? true });
    return this;
  }

  limit(n: number) {
    this.limitVal = n;
    return this;
  }

  range(from: number, to: number) {
    this.rangeVal = [from, to];
    return this;
  }

  maybeSingle() {
    this.singleMode = true;
    return this;
  }

  then<TResult1 = QueryResult<any>, TResult2 = never>(
    onfulfilled?: ((value: QueryResult<any>) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }

  private async execute(): Promise<QueryResult<any>> {
    try {
      const db = await ensureDb();
      const uid = currentUserId(db);

      if (this.op === "select") {
        if (!uid) return { data: null, error: { message: "permission denied" } };
        if (
          (this.table === "suppliers" ||
            this.table === "supplier_balances" ||
            this.table === "purchases" ||
            this.table === "purchase_items" ||
            this.table === "supplier_payments") &&
          !canManage(db, uid)
        ) {
          return { data: null, error: { message: "permission denied" } };
        }
        if (this.table === "activity_logs" && !isAdmin(db, uid)) {
          return { data: null, error: { message: "permission denied" } };
        }

        let source: Row[];
        if (this.table === "medicine_stock") source = computeMedicineStock(db);
        else if (this.table === "supplier_balances") source = computeSupplierBalances(db);
        else if (this.table === "customer_balances") source = computeCustomerBalances(db);
        else source = (db[this.table as StoreName] ?? []) as Row[];

        let filtered = source.filter((r) => this.filters.every((fn) => fn(r)));

        if (this.orders.length > 0) {
          filtered = [...filtered].sort((a, b) => {
            for (const o of this.orders) {
              const cmp = compareValues(a[o.col], b[o.col]);
              if (cmp !== 0) return o.ascending ? cmp : -cmp;
            }
            return 0;
          });
        }

        const totalCount = filtered.length;
        if (this.rangeVal) {
          filtered = filtered.slice(this.rangeVal[0], this.rangeVal[1] + 1);
        } else if (this.limitVal !== null) {
          filtered = filtered.slice(0, this.limitVal);
        }

        const enriched = enrichRows(db, this.table, filtered, this.selectCols);
        if (this.singleMode) {
          return { data: enriched[0] ?? null, error: null };
        }
        return {
          data: enriched,
          error: null,
          count: this.countMode === "exact" ? totalCount : null,
        };
      }

      if (!uid) return { data: null, error: { message: "permission denied" } };
      const storeName = this.table as StoreName;
      const dirty: StoreName[] = [storeName];

      if (this.op === "insert") {
        this.assertWritePermission(db, uid, "insert");
        const items = Array.isArray(this.payload) ? this.payload : [this.payload!];
        const inserted: Row[] = [];
        for (const item of items) {
          const row: Row = { id: uuid(), created_at: nowIso(), ...item };
          this.validateUnique(db, row);
          db[storeName].push(row);
          inserted.push(row);
          this.logMutation(db, uid, "Added", row);
        }
        if (["categories", "medicines", "suppliers", "customers", "supplier_payments", "customer_payments"].includes(this.table)) {
          dirty.push("activity_logs");
        }
        await persist(dirty);
        return { data: this.singleMode ? inserted[0] ?? null : inserted, error: null };
      }

      if (this.op === "update") {
        this.assertWritePermission(db, uid, "update");
        const targets = db[storeName].filter((r) => this.filters.every((fn) => fn(r)));
        for (const row of targets) {
          const candidate = { ...row, ...this.payload };
          this.validateUnique(db, candidate, row.id as string);
          Object.assign(row, this.payload);
          this.logMutation(db, uid, "Updated", row);
        }
        if (["categories", "medicines", "suppliers", "customers"].includes(this.table)) {
          dirty.push("activity_logs");
        }
        await persist(dirty);
        return { data: targets, error: null };
      }

      if (this.op === "upsert") {
        this.assertWritePermission(db, uid, "upsert");
        const items = Array.isArray(this.payload) ? this.payload : [this.payload!];
        for (const item of items) {
          const keyVal = item[this.onConflictCol];
          let existing = keyVal !== undefined ? db[storeName].find((r) => r[this.onConflictCol] === keyVal) : undefined;
          if (!existing && this.table === "categories" && item.name) {
            const nameLower = String(item.name).trim().toLowerCase();
            existing = db.categories.find((r) => String(r.name ?? "").trim().toLowerCase() === nameLower);
          }
          if (!existing && this.table === "medicines" && item.barcode) {
            const code = String(item.barcode).trim();
            if (code) existing = db.medicines.find((r) => String(r.barcode ?? "").trim() === code);
          }
          if (existing) {
            if (this.table === "user_roles" && existing.role === "admin" && item.role !== "admin") {
              const adminCount = db.user_roles.filter((r) => r.role === "admin").length;
              if (adminCount <= 1) throw new Error("At least one Admin is required.");
            }
            const candidate = { ...existing, ...item, id: existing.id };
            this.validateUnique(db, candidate, existing.id as string);
            Object.assign(existing, item, { id: existing.id });
          } else {
            const row: Row = { id: uuid(), created_at: nowIso(), ...item };
            this.validateUnique(db, row);
            db[storeName].push(row);
          }
        }
        await persist(dirty);
        return { data: items, error: null };
      }

      if (this.op === "delete") {
        this.assertWritePermission(db, uid, "delete");
        const toDelete = db[storeName].filter((r) => this.filters.every((fn) => fn(r)));
        for (const row of toDelete) {
          this.validateDelete(db, row);
        }
        const deleteIds = new Set(toDelete.map((r) => r.id));
        db[storeName] = db[storeName].filter((r) => !deleteIds.has(r.id));
        for (const row of toDelete) {
          this.logMutation(db, uid, "Deleted", row);
        }
        if (["categories", "medicines", "suppliers", "customers"].includes(this.table)) {
          dirty.push("activity_logs");
        }
        await persist(dirty);
        return { data: toDelete, error: null };
      }

      return { data: null, error: null };
    } catch (err) {
      return { data: null, error: { message: err instanceof Error ? err.message : String(err) } };
    }
  }

  private assertWritePermission(db: Record<StoreName, Row[]>, uid: string, op: string) {
    if (this.table === "profiles" && op === "update") return;
    if (this.table === "user_roles") {
      if (!isAdmin(db, uid)) throw new Error("permission denied");
      return;
    }
    if (["categories", "medicines", "suppliers", "supplier_payments"].includes(this.table)) {
      if (!canManage(db, uid)) throw new Error("permission denied");
      return;
    }
    if (this.table === "customers") {
      if (op === "delete" ? !canManage(db, uid) : !isStaff(db, uid)) throw new Error("permission denied");
      return;
    }
    if (this.table === "customer_payments") {
      if (!isStaff(db, uid)) throw new Error("permission denied");
    }
  }

  private validateUnique(db: Record<StoreName, Row[]>, row: Row, ignoreId?: string) {
    if (this.table === "categories") {
      const name = String(row.name ?? "").trim().toLowerCase();
      if (db.categories.some((c) => c.id !== ignoreId && String(c.name ?? "").trim().toLowerCase() === name)) {
        throw new Error("duplicate key value violates unique constraint");
      }
    }
    if (this.table === "medicines" && row.barcode) {
      const code = String(row.barcode).trim();
      if (code && db.medicines.some((m) => m.id !== ignoreId && String(m.barcode ?? "").trim() === code)) {
        throw new Error("duplicate key value violates unique constraint");
      }
    }
  }

  private validateDelete(db: Record<StoreName, Row[]>, row: Row) {
    if (this.table === "categories" && db.medicines.some((m) => m.category_id === row.id)) {
      throw new Error("violates foreign key constraint");
    }
    if (
      this.table === "medicines" &&
      (db.batches.some((b) => b.medicine_id === row.id) ||
        db.purchase_items.some((p) => p.medicine_id === row.id) ||
        db.sale_items.some((s) => s.medicine_id === row.id))
    ) {
      throw new Error("violates foreign key constraint");
    }
    if (this.table === "suppliers" && db.purchases.some((p) => p.supplier_id === row.id)) {
      throw new Error("violates foreign key constraint");
    }
    if (this.table === "customers" && db.sales.some((s) => s.customer_id === row.id)) {
      throw new Error("violates foreign key constraint");
    }
    if (this.table === "user_roles" && row.role === "admin") {
      const adminCount = db.user_roles.filter((r) => r.role === "admin").length;
      if (adminCount <= 1) throw new Error("At least one Admin is required.");
    }
  }

  private logMutation(db: Record<StoreName, Row[]>, uid: string, verb: string, row: Row) {
    const entityMap: Record<string, string> = {
      categories: "category",
      medicines: "medicine",
      suppliers: "supplier",
      customers: "customer",
    };
    if (entityMap[this.table]) {
      addActivityLog(db, uid, `${verb} ${entityMap[this.table]}`, String(row.name ?? ""));
    } else if (this.table === "supplier_payments" && verb === "Added") {
      addActivityLog(db, uid, "Paid supplier", String(row.amount ?? ""));
    } else if (this.table === "customer_payments" && verb === "Added") {
      addActivityLog(db, uid, "Received customer payment", String(row.amount ?? ""));
    }
  }
}

// ============================================================================
// RPC Implementations
// ============================================================================

async function runRpc(fn: string, args: Row = {}): Promise<QueryResult<any>> {
  try {
    const db = await ensureDb();
    const uid = currentUserId(db);
    if (!uid) throw new Error("permission denied");

    if (fn === "dashboard_stats") {
      const today = localDay();
      const monthPrefix = today.slice(0, 7);
      const stockRows = computeMedicineStock(db);
      const todaySales = db.sales
        .filter((s) => localDay(new Date(String(s.created_at))) === today)
        .reduce((sum, s) => sum + num(s.total), 0);
      const monthRevenue = db.sales
        .filter((s) => localDay(new Date(String(s.created_at))).startsWith(monthPrefix))
        .reduce((sum, s) => sum + num(s.total), 0);
      const soonLimit = localDay(addDays(new Date(), 60));

      return {
        data: {
          total_medicines: db.medicines.length,
          today_sales: round2(todaySales),
          month_revenue: round2(monthRevenue),
          low_stock: stockRows.filter((m) => m.is_low).length,
          expired: db.batches.filter((b) => num(b.quantity) > 0 && String(b.expiry_date) < today).length,
          expiring_soon: db.batches.filter(
            (b) => num(b.quantity) > 0 && String(b.expiry_date) >= today && String(b.expiry_date) <= soonLimit,
          ).length,
        },
        error: null,
      };
    }

    if (fn === "sales_by_day") {
      const from = String(args._from);
      const to = String(args._to);
      const days = eachDayOfInterval({ start: parseISO(from), end: parseISO(to) }).map((d) => localDay(d));

      const costBySale = new Map<string, number>();
      for (const si of db.sale_items) {
        const sid = String(si.sale_id);
        costBySale.set(sid, (costBySale.get(sid) ?? 0) + num(si.quantity) * num(si.unit_cost));
      }

      const byDay = new Map<string, { revenue: number; cost: number; invoices: number }>();
      for (const s of db.sales) {
        const day = localDay(new Date(String(s.created_at)));
        if (day < from || day > to) continue;
        const cur = byDay.get(day) ?? { revenue: 0, cost: 0, invoices: 0 };
        cur.revenue += num(s.total);
        cur.cost += costBySale.get(String(s.id)) ?? 0;
        cur.invoices += 1;
        byDay.set(day, cur);
      }

      return {
        data: days.map((day) => {
          const v = byDay.get(day) ?? { revenue: 0, cost: 0, invoices: 0 };
          return {
            day,
            revenue: round2(v.revenue),
            cost: round2(v.cost),
            profit: round2(v.revenue - v.cost),
            invoices: v.invoices,
          };
        }),
        error: null,
      };
    }

    if (fn === "purchases_by_day") {
      const from = String(args._from);
      const to = String(args._to);
      const byDay = new Map<string, { total: number; purchases: number }>();

      for (const p of db.purchases) {
        if (p.status !== "received") continue;
        const day = localDay(new Date(String(p.created_at)));
        if (day < from || day > to) continue;
        const cur = byDay.get(day) ?? { total: 0, purchases: 0 };
        cur.total += num(p.total) - num(p.returned_total);
        cur.purchases += 1;
        byDay.set(day, cur);
      }

      const rows = Array.from(byDay.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([day, v]) => ({ day, total: round2(v.total), purchases: v.purchases }));
      return { data: rows, error: null };
    }

    if (fn === "create_sale") {
      if (!isStaff(db, uid)) throw new Error("You do not have access to make sales");
      const items = args._items as Array<{ medicine_id: string; quantity: number; discount?: number }> | null;
      if (!Array.isArray(items) || items.length === 0) throw new Error("The cart is empty");

      const customerId = (args._customer_id as string | null) ?? null;
      const today = localDay();
      const userName = getUserName(db, uid);
      const saleId = uuid();
      const inv = nextInvoiceNo(db, "sales_invoice_no");
      const createdAt = nowIso();

      // Validate and prepare batch updates before mutating state
      const batchUpdates = new Map<string, number>();
      const newSaleItems: Row[] = [];
      const newMovements: Row[] = [];
      let subtotal = 0;

      for (const item of items) {
        const qty = Math.trunc(num(item.quantity));
        const disc = round2(num(item.discount, 0));
        if (qty <= 0) throw new Error("Quantity must be at least 1");

        const med = db.medicines.find((m) => m.id === item.medicine_id);
        if (!med) throw new Error("Medicine not found");
        const sellingPrice = num(med.selling_price);
        if (disc < 0 || disc > sellingPrice * qty) {
          throw new Error(`Discount for ${med.name} is not valid`);
        }

        const batches = db.batches
          .filter((b) => {
            const rem = batchUpdates.has(b.id as string) ? batchUpdates.get(b.id as string)! : num(b.quantity);
            return b.medicine_id === med.id && rem > 0 && String(b.expiry_date) >= today;
          })
          .sort((a, b) => {
            const expCmp = String(a.expiry_date).localeCompare(String(b.expiry_date));
            return expCmp !== 0 ? expCmp : String(a.created_at).localeCompare(String(b.created_at));
          });

        let need = qty;
        let first = true;
        for (const batch of batches) {
          if (need === 0) break;
          const avail = batchUpdates.has(batch.id as string) ? batchUpdates.get(batch.id as string)! : num(batch.quantity);
          const take = Math.min(need, avail);
          batchUpdates.set(batch.id as string, avail - take);

          newSaleItems.push({
            id: uuid(),
            sale_id: saleId,
            medicine_id: med.id,
            batch_id: batch.id,
            quantity: take,
            unit_price: sellingPrice,
            unit_cost: num(batch.unit_cost),
            discount: first ? disc : 0,
          });
          newMovements.push({
            id: uuid(),
            medicine_id: med.id,
            batch_id: batch.id,
            type: "sale",
            quantity: -take,
            reason: `Invoice #${inv}`,
            created_by: uid,
            created_by_name: userName,
            created_at: createdAt,
          });
          need -= take;
          first = false;
        }
        if (need > 0) throw new Error(`Not enough stock for ${med.name}`);
        subtotal += sellingPrice * qty - disc;
      }

      subtotal = round2(subtotal);
      const saleDiscount = round2(num(args._discount, 0));
      if (saleDiscount < 0 || saleDiscount > subtotal) throw new Error("Discount is not valid");
      const total = round2(subtotal - saleDiscount);
      const paid = customerId === null ? total : Math.min(Math.max(round2(num(args._paid, 0)), 0), total);

      for (const [batchId, newQty] of batchUpdates.entries()) {
        const b = db.batches.find((x) => x.id === batchId);
        if (b) b.quantity = newQty;
      }
      db.sales.push({
        id: saleId,
        invoice_no: inv,
        customer_id: customerId,
        subtotal,
        discount: saleDiscount,
        total,
        paid,
        created_by: uid,
        created_by_name: userName,
        created_at: createdAt,
      });
      db.sale_items.push(...newSaleItems);
      db.stock_movements.push(...newMovements);

      if (customerId !== null && paid > 0) {
        db.customer_payments.push({
          id: uuid(),
          customer_id: customerId,
          sale_id: saleId,
          amount: paid,
          note: "Paid at sale",
          created_by: uid,
          created_at: createdAt,
        });
      }
      addActivityLog(db, uid, "Made a sale", `Invoice #${inv}, total ${total}`);

      await persist(["_meta", "batches", "sales", "sale_items", "stock_movements", "customer_payments", "activity_logs"]);
      return { data: saleId, error: null };
    }

    if (fn === "receive_purchase") {
      if (!canManage(db, uid)) throw new Error("You do not have access to receive purchases");
      const purchaseId = String(args._purchase_id);
      const p = db.purchases.find((x) => x.id === purchaseId);
      if (!p) throw new Error("Purchase not found");
      if (p.status !== "ordered") throw new Error("This purchase was already received");

      const userName = getUserName(db, uid);
      const now = nowIso();
      const items = db.purchase_items.filter((pi) => pi.purchase_id === purchaseId);
      for (const it of items) {
        const batchId = uuid();
        db.batches.push({
          id: batchId,
          medicine_id: it.medicine_id,
          batch_number: it.batch_number,
          expiry_date: it.expiry_date,
          quantity: num(it.quantity),
          unit_cost: num(it.unit_cost),
          purchase_item_id: it.id,
          created_at: now,
        });
        db.stock_movements.push({
          id: uuid(),
          medicine_id: it.medicine_id,
          batch_id: batchId,
          type: "purchase",
          quantity: num(it.quantity),
          reason: `Purchase #${p.invoice_no}`,
          created_by: uid,
          created_by_name: userName,
          created_at: now,
        });
        const med = db.medicines.find((m) => m.id === it.medicine_id);
        if (med) med.purchase_price = num(it.unit_cost);
      }
      p.status = "received";
      p.received_at = now;
      addActivityLog(db, uid, "Received purchase", `Purchase #${p.invoice_no}`);
      await persist(["purchases", "batches", "stock_movements", "medicines", "activity_logs"]);
      return { data: null, error: null };
    }

    if (fn === "create_purchase") {
      if (!canManage(db, uid)) throw new Error("You do not have access to create purchases");
      const items = args._items as Array<{
        medicine_id: string;
        batch_number: string;
        expiry_date: string;
        quantity: number;
        unit_cost: number;
      }> | null;
      if (!Array.isArray(items) || items.length === 0) throw new Error("Add at least one item");

      const supplierId = String(args._supplier_id);
      const receive = Boolean(args._receive);
      const notes = String(args._notes ?? "");
      const userName = getUserName(db, uid);
      const purchaseId = uuid();
      const inv = nextInvoiceNo(db, "purchases_invoice_no");
      const now = nowIso();

      let total = 0;
      const newItems: Row[] = [];
      for (const item of items) {
        const qty = Math.trunc(num(item.quantity));
        const cost = round2(num(item.unit_cost));
        const batchNo = String(item.batch_number ?? "").trim();
        if (qty <= 0) throw new Error("Quantity must be at least 1");
        if (cost < 0) throw new Error("Cost is not valid");
        if (!batchNo) throw new Error("Batch number is required");
        newItems.push({
          id: uuid(),
          purchase_id: purchaseId,
          medicine_id: item.medicine_id,
          batch_number: batchNo,
          expiry_date: item.expiry_date,
          quantity: qty,
          unit_cost: cost,
          returned_qty: 0,
        });
        total += qty * cost;
      }
      total = round2(total);
      const paid = Math.min(Math.max(round2(num(args._paid, 0)), 0), total);

      db.purchases.push({
        id: purchaseId,
        invoice_no: inv,
        supplier_id: supplierId,
        status: "ordered",
        total,
        returned_total: 0,
        notes,
        created_by: uid,
        created_by_name: userName,
        created_at: now,
        received_at: null,
      });
      db.purchase_items.push(...newItems);

      if (paid > 0) {
        db.supplier_payments.push({
          id: uuid(),
          supplier_id: supplierId,
          purchase_id: purchaseId,
          amount: paid,
          note: `Paid with purchase #${inv}`,
          created_by: uid,
          created_at: now,
        });
      }
      addActivityLog(db, uid, "Created purchase", `Purchase #${inv}, total ${total}`);
      await persist(["_meta", "purchases", "purchase_items", "supplier_payments", "activity_logs"]);

      if (receive) {
        await runRpc("receive_purchase", { _purchase_id: purchaseId });
      }
      return { data: purchaseId, error: null };
    }

    if (fn === "return_purchase_item") {
      if (!canManage(db, uid)) throw new Error("You do not have access to return purchases");
      const itemId = String(args._item_id);
      const qty = Math.trunc(num(args._qty));
      const reason = String(args._reason ?? "").trim() || "Returned to supplier";
      if (qty <= 0) throw new Error("Quantity must be at least 1");

      const it = db.purchase_items.find((x) => x.id === itemId);
      if (!it) throw new Error("Item not found");
      const p = db.purchases.find((x) => x.id === it.purchase_id);
      if (!p || p.status !== "received") throw new Error("Only received purchases can be returned");
      const b = db.batches.find((x) => x.purchase_item_id === itemId);
      if (!b) throw new Error("Stock for this item was not found");
      if (qty > num(it.quantity) - num(it.returned_qty)) throw new Error("Cannot return more than was purchased");
      if (qty > num(b.quantity)) throw new Error(`Only ${b.quantity} left in stock to return`);

      b.quantity = num(b.quantity) - qty;
      it.returned_qty = num(it.returned_qty) + qty;
      p.returned_total = round2(num(p.returned_total) + qty * num(it.unit_cost));

      db.stock_movements.push({
        id: uuid(),
        medicine_id: it.medicine_id,
        batch_id: b.id,
        type: "purchase_return",
        quantity: -qty,
        reason,
        created_by: uid,
        created_by_name: getUserName(db, uid),
        created_at: nowIso(),
      });
      addActivityLog(db, uid, "Returned purchase items", `Purchase #${p.invoice_no}, qty ${qty}`);
      await persist(["batches", "purchase_items", "purchases", "stock_movements", "activity_logs"]);
      return { data: null, error: null };
    }

    if (fn === "stock_in") {
      if (!canManage(db, uid)) throw new Error("You do not have access to change stock");
      const medId = String(args._medicine_id);
      const batchNo = String(args._batch_number ?? "").trim();
      const expiryDate = String(args._expiry_date ?? "");
      const qty = Math.trunc(num(args._quantity));
      const unitCost = Math.max(num(args._unit_cost, 0), 0);

      if (qty <= 0) throw new Error("Quantity must be at least 1");
      if (!batchNo) throw new Error("Batch number is required");
      if (!expiryDate) throw new Error("Expiry date is required");
      const med = db.medicines.find((m) => m.id === medId);
      if (!med) throw new Error("Medicine not found");

      const batchId = uuid();
      const now = nowIso();
      db.batches.push({
        id: batchId,
        medicine_id: medId,
        batch_number: batchNo,
        expiry_date: expiryDate,
        quantity: qty,
        unit_cost: round2(unitCost),
        purchase_item_id: null,
        created_at: now,
      });
      db.stock_movements.push({
        id: uuid(),
        medicine_id: medId,
        batch_id: batchId,
        type: "stock_in",
        quantity: qty,
        reason: `Batch ${batchNo}`,
        created_by: uid,
        created_by_name: getUserName(db, uid),
        created_at: now,
      });
      addActivityLog(db, uid, "Stock in", `${med.name} x${qty}`);
      await persist(["batches", "stock_movements", "activity_logs"]);
      return { data: batchId, error: null };
    }

    if (fn === "adjust_stock") {
      if (!canManage(db, uid)) throw new Error("You do not have access to change stock");
      const batchId = String(args._batch_id);
      const newQty = Math.trunc(num(args._new_quantity));
      const type = String(args._type);
      const reason = String(args._reason ?? "").trim();

      if (type !== "stock_out" && type !== "adjustment") throw new Error("Unknown stock change");
      if (newQty < 0) throw new Error("Quantity cannot be below zero");
      const b = db.batches.find((x) => x.id === batchId);
      if (!b) throw new Error("Batch not found");

      const delta = newQty - num(b.quantity);
      if (delta === 0) return { data: null, error: null };
      if (type === "stock_out" && delta > 0) throw new Error("Stock out can only reduce stock");

      b.quantity = newQty;
      const med = db.medicines.find((m) => m.id === b.medicine_id);
      db.stock_movements.push({
        id: uuid(),
        medicine_id: b.medicine_id,
        batch_id: batchId,
        type,
        quantity: delta,
        reason,
        created_by: uid,
        created_by_name: getUserName(db, uid),
        created_at: nowIso(),
      });
      addActivityLog(
        db,
        uid,
        type === "stock_out" ? "Stock out" : "Stock adjustment",
        `${med?.name ?? "Medicine"} ${delta}`,
      );
      await persist(["batches", "stock_movements", "activity_logs"]);
      return { data: null, error: null };
    }

    throw new Error(`Unknown offline RPC: ${fn}`);
  } catch (err) {
    return { data: null, error: { message: err instanceof Error ? err.message : String(err) } };
  }
}

// ============================================================================
// Offline Client (drop-in replacement for Supabase client)
// ============================================================================

const offlineDbImpl = {
  from(table: string) {
    return new OfflineQueryBuilder(table);
  },

  rpc(fn: string, args: Record<string, unknown> = {}) {
    return runRpc(fn, args);
  },

  auth: {
    async getSession(): Promise<{ data: { session: AuthSession | null }; error: null }> {
      const db = await ensureDb();
      return { data: { session: buildSession(db, currentUserId(db)) }, error: null };
    },

    async getUser(): Promise<{ data: { user: AuthSession["user"] | null }; error: null }> {
      const db = await ensureDb();
      const session = buildSession(db, currentUserId(db));
      return { data: { user: session?.user ?? null }, error: null };
    },

    async signUp(params: {
      email: string;
      password: string;
      options?: { data?: { full_name?: string } };
    }): Promise<{
      data: { user: AuthSession["user"] | null; session: AuthSession | null };
      error: { message: string } | null;
    }> {
      const db = await ensureDb();
      const email = params.email.trim().toLowerCase();
      const fullName = String(params.options?.data?.full_name ?? "").trim();

      if (db.auth_users.some((u) => String(u.email).toLowerCase() === email)) {
        return { data: { user: null, session: null }, error: { message: "An account with this email already exists." } };
      }

      const id = uuid();
      const now = nowIso();
      const password_hash = await hashPassword(params.password, id);

      db.auth_users.push({ id, email, password_hash, full_name: fullName, created_at: now });
      db.profiles.push({ id, full_name: fullName, email, created_at: now });

      const dirty: StoreName[] = ["auth_users", "profiles", "_meta"];
      if (db.user_roles.length === 0) {
        db.user_roles.push({ id: uuid(), user_id: id, role: "admin", created_at: now });
        dirty.push("user_roles");
      }

      getMetaState(db).session_user_id = id;
      await persist(dirty);

      const session = buildSession(db, id);
      emitAuth("SIGNED_IN", session);
      return { data: { user: session?.user ?? null, session }, error: null };
    },

    async signInWithPassword(params: {
      email: string;
      password: string;
    }): Promise<{
      data: { user: AuthSession["user"] | null; session: AuthSession | null };
      error: { message: string } | null;
    }> {
      const db = await ensureDb();
      const email = params.email.trim().toLowerCase();
      const user = db.auth_users.find((u) => String(u.email).toLowerCase() === email) as AuthUserRecord | undefined;
      if (!user) {
        return { data: { user: null, session: null }, error: { message: "Invalid email or password" } };
      }

      const hash = await hashPassword(params.password, user.id);
      if (hash !== user.password_hash) {
        return { data: { user: null, session: null }, error: { message: "Invalid email or password" } };
      }

      getMetaState(db).session_user_id = user.id;
      await persist(["_meta"]);

      const session = buildSession(db, user.id);
      emitAuth("SIGNED_IN", session);
      return { data: { user: session?.user ?? null, session }, error: null };
    },

    async updateUser(params: { password?: string }): Promise<{ error: { message: string } | null }> {
      const db = await ensureDb();
      const uid = currentUserId(db);
      if (!uid) return { error: { message: "You must be signed in to update your password." } };
      const user = db.auth_users.find((u) => u.id === uid) as AuthUserRecord | undefined;
      if (!user) return { error: { message: "Account not found." } };
      if (params.password) {
        user.password_hash = await hashPassword(params.password, user.id);
        await persist(["auth_users"]);
      }
      emitAuth("USER_UPDATED", buildSession(db, uid));
      return { error: null };
    },

    async signOut(): Promise<{ error: null }> {
      const db = await ensureDb();
      getMetaState(db).session_user_id = null;
      await persist(["_meta"]);
      emitAuth("SIGNED_OUT", null);
      return { error: null };
    },

    onAuthStateChange(listener: AuthListener) {
      authListeners.add(listener);
      return {
        data: {
          subscription: {
            unsubscribe: () => {
              authListeners.delete(listener);
            },
          },
        },
      };
    },
  },
};

export const offlineDb = offlineDbImpl as unknown as Pick<SupabaseClient<Database>, "from" | "rpc"> & {
  auth: typeof offlineDbImpl.auth;
};
