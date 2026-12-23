# MediStock — Offline-First Pharmacy Management System

**MediStock** is a full-featured, offline-first pharmacy management web application built with **React 19**, **TanStack Start / Router**, **Tailwind CSS**, and a **local SQLite3 database** (`data/medistock.sqlite3`).

All inventory, sales, purchases, customer/supplier ledgers, and staff accounts are stored directly inside the project's `data/medistock.sqlite3` file—meaning your data stays safe on disk even if you clear your browser history or site data, and the app works completely offline without any external cloud or login provider.

---

## Key Features

- **100% Offline & Persistent SQLite3 Storage**
  - Stores all application data in [`data/medistock.sqlite3`](data/medistock.sqlite3) using Node.js's built-in `node:sqlite` (`DatabaseSync`) with WAL mode and atomic transactions, mirrored with an IndexedDB client cache.
  - Clearing browser storage will **not** delete your pharmacy records.
- **Local Authentication & Role-Based Access**
  - Email & password sign-in and account creation (`src/routes/auth.tsx`).
  - The **first account created** automatically becomes **Admin**; subsequent accounts wait on `/pending` until an Admin assigns a role (`admin`, `pharmacist`, or `salesman`).
- **Point of Sale (POS)** (`/pos`)
  - Fast medicine lookup by name, generic name, brand, or barcode.
  - Automatic **FEFO** (First-Expired, First-Out) batch stock deduction.
  - Item-level and invoice-level discounts, walk-in or registered customer billing, and partial/credit payments.
- **Inventory & Batch Management** (`/inventory`, `/medicines`, `/categories`)
  - Track batches, expiry dates, unit costs, low-stock reorder levels, expired stock, and expiring-soon alerts.
  - Supports **Stock In**, **Stock Out**, and **Stock Adjustments** with a full movement audit trail.
- **Purchases & Suppliers** (`/purchases`, `/suppliers`)
  - Create purchase orders, receive stock into batches, process supplier returns, and track supplier payments & dues.
- **Sales, Invoices & Customers** (`/sales`, `/customers`)
  - Printable sale invoices (`/invoices/$saleId`) and purchase invoices (`/purchase-invoices/$purchaseId`).
  - Track customer purchase history, payments, and outstanding dues.
- **Dashboard & Reports** (`/dashboard`, `/reports`)
  - Real-time KPIs (today's sales, monthly revenue, low stock, expired/expiring batches), 30-day revenue charts, stock valuation, and expiry reports.
- **Staff, Activity Logs & Backup** (`/users`, `/settings`)
  - Manage staff roles and inspect activity logs.
  - Export full JSON backups and restore categories, medicines, suppliers, and customers from file.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **UI & Styling** | React 19, Tailwind CSS v4, shadcn/ui (Radix UI), Lucide Icons, Recharts |
| **Routing & State** | TanStack Start, TanStack Router, TanStack Query |
| **Validation** | Zod, React Hook Form |
| **Offline Database** | Node.js `node:sqlite` (`data/medistock.sqlite3`) + IndexedDB cache |
| **Testing & Tooling** | Vite 8, Vitest, Testing Library, TypeScript, ESLint, Prettier |

---

## Getting Started

### Prerequisites

- **Node.js v22.5+** (tested on **Node.js v24.20.0** — required for built-in `node:sqlite` support)
- **npm**

### Installation & Running Locally

```sh
# 1. Install dependencies
npm install

# 2. Start the development server
npm run dev
```

Open **http://localhost:8080/** in your browser.

> **Full Documentation:** See **[USER_MANUAL.md](USER_MANUAL.md)** for complete setup instructions, role permissions, POS/FEFO workflows, inventory & batch management, backup/restore, and troubleshooting.

> **Windows PowerShell note:** If `npm` is blocked by execution policy (`npm.ps1 cannot be loaded`), run `npm.cmd install` and `npm.cmd run dev` instead.

### First-Time Setup

1. Open `http://localhost:8080/` and switch to the **Create account** tab.
2. Register your first account—this user is automatically assigned the **Admin** role.
3. All data you create will be saved in `data/medistock.sqlite3`.

---

## Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite development server on port `8080` with the SQLite3 middleware |
| `npm run build` | Build client and SSR production bundles |
| `npm run preview` | Preview the production build locally |
| `npm test` | Run the Vitest test suite (`vitest run`) |
| `npm run test:watch` | Run Vitest in watch mode |
| `npm run lint` | Run ESLint across the codebase |
| `npm run format` | Format files with Prettier |

---

## Project Structure

```text
├── data/
│   └── medistock.sqlite3          # Persistent local SQLite3 database (auto-created)
├── drizzle/
│   └── migrations/                # Reference SQL schema & business rules
├── src/
│   ├── components/                # App shell, dialogs, pickers, shadcn/ui components
│   ├── hooks/                     # Auth & action hooks
│   ├── lib/
│   │   ├── offline-db.ts          # Offline query engine, views, RPCs & auth
│   │   ├── queries.ts             # TanStack Query definitions
│   │   ├── backup.ts              # JSON backup & restore helpers
│   │   └── cart.ts                # POS cart calculations
│   ├── routes/
│   │   ├── auth.tsx               # Local Sign in / Create account
│   │   └── _authenticated/        # Dashboard, POS, Inventory, Purchases, Sales, Reports, etc.
│   └── test/                      # Unit & routing tests (Vitest)
└── vite.config.ts                 # Vite config + /api/offline-db SQLite3 middleware
```
