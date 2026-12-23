// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// Never set ssr.external or resolve.external: the Worker has no runtime module resolution, so
// the build fails. Never add compression (compressPublicAssets, vite-plugin-compression):
// hosting already compresses at the edge.
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import fs from "node:fs";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import { DatabaseSync } from "node:sqlite";
import type { Plugin } from "vite";
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

const DATA_DIR = path.resolve(process.cwd(), "data");
const SQLITE_FILE = path.join(DATA_DIR, "medistock.sqlite3");
const LEGACY_JSON_FILE = path.join(DATA_DIR, "medistock-db.json");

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

let sqliteDb: DatabaseSync | null = null;

function getSqliteDb(): DatabaseSync {
  if (sqliteDb) return sqliteDb;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = new DatabaseSync(SQLITE_FILE);
  db.exec("PRAGMA journal_mode = WAL;");
  for (const table of STORE_NAMES) {
    db.exec(`CREATE TABLE IF NOT EXISTS "${table}" (id TEXT PRIMARY KEY, data TEXT NOT NULL);`);
  }

  // Migrate any existing data from legacy medistock-db.json if SQLite _meta is empty
  const metaCount = db.prepare('SELECT COUNT(*) AS cnt FROM "_meta"').get() as { cnt: number };
  if (metaCount.cnt === 0 && fs.existsSync(LEGACY_JSON_FILE)) {
    try {
      const legacy = JSON.parse(fs.readFileSync(LEGACY_JSON_FILE, "utf8")) as Record<string, Array<{ id: string }>>;
      writeStores(db, legacy);
      fs.unlinkSync(LEGACY_JSON_FILE);
    } catch {
      // Ignore legacy migration errors
    }
  }

  sqliteDb = db;
  return db;
}

function readAllStores(db: DatabaseSync): { exists: boolean; data: Record<string, unknown[]> | null } {
  const metaCount = db.prepare('SELECT COUNT(*) AS cnt FROM "_meta"').get() as { cnt: number };
  if (metaCount.cnt === 0) {
    return { exists: false, data: null };
  }
  const data: Record<string, unknown[]> = {};
  for (const table of STORE_NAMES) {
    const rows = db.prepare(`SELECT data FROM "${table}"`).all() as Array<{ data: string }>;
    data[table] = rows.map((r) => JSON.parse(r.data));
  }
  return { exists: true, data };
}

function writeStores(db: DatabaseSync, snapshot: Record<string, Array<{ id: string }>>, storeNames: readonly string[] = STORE_NAMES) {
  db.exec("BEGIN IMMEDIATE;");
  try {
    for (const table of storeNames) {
      if (!STORE_NAMES.includes(table as (typeof STORE_NAMES)[number])) continue;
      db.exec(`DELETE FROM "${table}";`);
      const rows = snapshot[table];
      if (Array.isArray(rows) && rows.length > 0) {
        const stmt = db.prepare(`INSERT INTO "${table}" (id, data) VALUES (?, ?);`);
        for (const row of rows) {
          stmt.run(String(row.id), JSON.stringify(row));
        }
      }
    }
    db.exec("COMMIT;");
  } catch (err) {
    db.exec("ROLLBACK;");
    throw err;
  }
}

function attachOfflineDbMiddleware(middlewares: {
  use: (path: string, fn: (req: IncomingMessage, res: ServerResponse, next: () => void) => void) => void;
}) {
  middlewares.use("/api/offline-db", (req, res, next) => {
    void (async () => {
      try {
        const db = getSqliteDb();

        if (req.method === "GET") {
          const result = readAllStores(db);
          res.statusCode = 200;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify(result));
          return;
        }

        if (req.method === "POST") {
          const chunks: Buffer[] = [];
          for await (const chunk of req) {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          }
          const body = Buffer.concat(chunks).toString("utf8");
          const parsed = JSON.parse(body) as {
            stores?: Record<string, Array<{ id: string }>>;
          } & Record<string, Array<{ id: string }>>;
          if (parsed.stores && typeof parsed.stores === "object") {
            writeStores(db, parsed.stores, Object.keys(parsed.stores));
          } else {
            writeStores(db, parsed);
          }
          res.statusCode = 200;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ ok: true }));
          return;
        }

        next();
      } catch (err) {
        res.statusCode = 500;
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ error: err instanceof Error ? err.message : "SQLite offline DB error" }));
      }
    })();
  });
}

function offlineFileDbPlugin(): Plugin {
  return {
    name: "medistock-offline-sqlite-db",
    configureServer(server) {
      attachOfflineDbMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachOfflineDbMiddleware(server.middlewares);
    },
  };
}

export default defineConfig({
  vite: {
    plugins: [offlineFileDbPlugin()],
    optimizeDeps: {
      include: [
        "lucide-react",
        "recharts",
        "date-fns",
        "zod",
        "@tanstack/react-router",
        "@tanstack/react-query",
      ],
    },
  },
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
});
