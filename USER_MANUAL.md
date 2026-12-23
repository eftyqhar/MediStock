# MediStock — Complete User Manual & Setup Guide

**Version:** 1.0  
**Architecture:** Offline-First Pharmacy Management System (`data/medistock.sqlite3` + IndexedDB fallback)

---

## Table of Contents

1. [Introduction & Architecture](#1-introduction--architecture)
2. [System Requirements & Installation](#2-system-requirements--installation)
3. [Running the Application (Desktop & Mobile)](#3-running-the-application-desktop--mobile)
4. [Authentication & Role-Based Access Control](#4-authentication--role-based-access-control)
5. [Dashboard & Alerts](#5-dashboard--alerts)
6. [Medicines & Categories](#6-medicines--categories)
7. [Suppliers & Purchases](#7-suppliers--purchases)
8. [Inventory & Batch Management](#8-inventory--batch-management)
9. [Point of Sale (POS) & FEFO Billing](#9-point-of-sale-pos--fefo-billing)
10. [Sales & Printable Invoices](#10-sales--printable-invoices)
11. [Customers & Due Ledgers](#11-customers--due-ledgers)
12. [Reports & Analytics](#12-reports--analytics)
13. [User Management & Activity Logs](#13-user-management--activity-logs)
14. [Settings, Backup & Restore](#14-settings-backup--restore)
15. [Troubleshooting & FAQ](#15-troubleshooting--faq)

---

## 1. Introduction & Architecture

**MediStock** is an offline-first pharmacy management system designed to run locally without requiring an internet connection, cloud database, or third-party OAuth logins.

### How Data Is Stored
- **Primary Storage (`data/medistock.sqlite3`):** All records—medicines, batches, stock movements, sales, purchases, suppliers, customers, staff accounts, and activity logs—are persisted in a local SQLite3 database file inside the project's `data/` folder using Node.js's built-in `node:sqlite` (`DatabaseSync`) engine with Write-Ahead Logging (WAL) and atomic transactions.
- **Browser Resilience:** Clearing your browser cache, cookies, or site data **does not** delete your pharmacy records. On reload, the app reads directly from `data/medistock.sqlite3` via the local `/api/offline-db` endpoint.
- **IndexedDB Fallback:** If the app is ever accessed without the local file middleware, it seamlessly falls back to browser IndexedDB (`medistock_offline_v1`).

---

## 2. System Requirements & Installation

### Prerequisites
- **Node.js v22.5 or newer** (tested on **Node.js v24.20.0**) — required for built-in `node:sqlite` support.
- **npm** (bundled with Node.js).
- A modern browser (Chrome, Edge, Firefox, or Safari on desktop or mobile).

### Step-by-Step Installation

1. **Clone or download the repository:**
   ```sh
   git clone https://github.com/eftyqhar/MediStock.git
   cd MediStock
   ```

2. **Install dependencies:**
   ```sh
   npm install
   ```
   > **Windows PowerShell Note:** If Windows blocks `npm` with an execution policy error (`npm.ps1 cannot be loaded`), use `npm.cmd` instead:
   > ```powershell
   > npm.cmd install
   > ```

3. **Verify the installation (optional):**
   ```sh
   npm test
   ```
   On Windows PowerShell:
   ```powershell
   npm.cmd test
   ```

---

## 3. Running the Application (Desktop & Mobile)

### Development Mode
```sh
npm run dev
```
*(Or `npm.cmd run dev` on Windows PowerShell.)*

Once started, Vite prints the local and network URLs:
- **Desktop (this computer):** `http://localhost:8080/` (or `http://localhost:8081/` if `8080` is busy)
- **Mobile / Tablet (same Wi-Fi):** Use the **Network** URL shown in the terminal (for example, `http://192.168.1.9:8080/`).

### Production Preview Mode
For maximum speed in daily use:
```sh
npm run build
npm run preview
```

### Mobile Experience
MediStock adapts automatically to phone and tablet screens:
- **Bottom Quick-Navigation Bar:** On mobile viewports, a fixed bottom bar provides one-tap access to **Home** (`/dashboard`), **POS** (`/pos`), **Medicines** (`/medicines`), **Sales** (`/sales`), and **More** (opens the full navigation drawer).
- **Responsive Tables & POS:** Tables scroll horizontally when needed, and POS cart controls use touch-friendly button sizing.

---

## 4. Authentication & Role-Based Access Control

### First-Time Account Setup
1. Open the app and click the **Create account** tab on `/auth`.
2. Enter your **Full name**, **Email**, and **Password** (minimum 8 characters).
3. **The very first account created is automatically promoted to `Admin`.**

### Subsequent Staff Accounts
- Any additional staff members who register via **Create account** are placed on the **Waiting for approval** screen (`/pending`).
- An **Admin** must go to **User Management** (`/users`) and assign them a role (`Admin`, `Pharmacist`, or `Salesman`) before they can access the system.

### Role Permissions Matrix

| Area / Feature | Admin | Pharmacist | Salesman |
| --- | :---: | :---: | :---: |
| Dashboard | Yes | Yes | Yes |
| Point of Sale (POS) | Yes | Yes | Yes |
| Sales & Invoices | Yes | Yes | Yes |
| Customers (View, Add, Edit, Payments) | Yes | Yes | Yes |
| View Medicines | Yes | Yes | Yes |
| Add / Edit / Delete Medicines & Categories | Yes | Yes | No |
| Inventory & Batches (Stock In, Adjust) | Yes | Yes | No |
| Suppliers & Purchases | Yes | Yes | No |
| Reports & Analytics | Yes | Yes | No |
| User Management & Activity Log | Yes | No | No |
| Backup & Restore | Yes | No | No |

---

## 5. Dashboard & Alerts

Route: `/dashboard`

- **KPI Cards:** Displays **Total Medicines**, **Today's Sales**, **Month Revenue**, and **Low Stock / Expiry** counts.
- **30-Day Sales Chart:** Visualizes daily revenue over the past 30 days.
- **Recent Sales & Purchases:** Quick overview of the latest transactions (purchases are hidden for Salesmen).
- **Low Stock & Expiring Soon Lists:** Highlights medicines at or below their reorder level and batches expiring within 60 days.
- **Top Bar Bell Icon (Alerts):** Aggregates low-stock medicines, expired batches with remaining quantity, and batches expiring within 60 days.

---

## 6. Medicines & Categories

### Categories (`/categories`)
- Pre-seeded with 8 standard pharmacy categories: `Tablet`, `Capsule`, `Syrup`, `Injection`, `Ointment`, `Drops`, `Inhaler`, and `Supplement`.
- Managers (`Admin` / `Pharmacist`) can add, rename, or delete unused categories. Categories linked to existing medicines cannot be deleted.

### Medicines (`/medicines`)
- Search medicines by **name**, **generic name**, **brand**, or **barcode**.
- **Add / Edit Medicine Fields:**
  - **Name** (e.g., `Napa 500mg`)
  - **Generic Name** (e.g., `Paracetamol`)
  - **Brand / Manufacturer**
  - **Category**
  - **Barcode** (must be unique if provided; supports barcode scanner input)
  - **Purchase Price** & **Selling Price**
  - **Reorder Level** (triggers Low Stock alerts when usable stock is at or below this number)
  - **Description**
- Deleting a medicine is blocked if it already has batches, purchase items, or sale items.

---

## 7. Suppliers & Purchases

### Suppliers (`/suppliers`)
- Manage supplier contact details (**Name**, **Contact Person**, **Phone**, **Email**, **Address**).
- Automatically calculates **Total Purchased**, **Total Paid**, and **Due** balance per supplier.
- Click a supplier to view their purchase and payment history, or record a **Supplier Payment**.

### Purchases (`/purchases` & `/purchase-invoices/$purchaseId`)
1. Click **New Purchase**, choose a **Supplier**, and add medicine lines with **Batch Number**, **Expiry Date**, **Quantity**, and **Unit Cost**.
2. Optionally enter the **Amount Paid** at purchase time.
3. Choose whether to **Receive immediately** or save as **Ordered** to receive later:
   - **Receiving a purchase** creates active inventory batches, logs `purchase` stock movements, and updates each medicine's `purchase_price` to the latest unit cost.
4. **Purchase Returns:** On any received purchase invoice (`/purchase-invoices/$purchaseId`), managers can return remaining batch quantities to the supplier with a reason, automatically deducting batch stock and updating `returned_total`.

---

## 8. Inventory & Batch Management

Route: `/inventory`

- **Batches Tab:** View all batches with remaining quantity (`all`, `expiring` within 90 days, or `expired`).
- **Stock In:** Add a new batch directly without a purchase order (select medicine, batch number, expiry date, quantity, and unit cost).
- **Stock Out / Adjust Stock:** Reduce damaged/lost stock (`stock_out`) or correct physical count discrepancies (`adjustment`) with a required note.
- **Low Stock Tab:** Lists all medicines whose non-expired stock is at or below `reorder_level`.
- **Movements Tab:** Chronological audit trail of every `purchase`, `purchase_return`, `sale`, `stock_in`, `stock_out`, and `adjustment`.

---

## 9. Point of Sale (POS) & FEFO Billing

Route: `/pos`

1. **Find Medicine:** Type a name, generic name, brand, or scan a **barcode** into the search bar. Pressing `Enter` on an exact barcode match adds it directly to the cart.
2. **Cart Controls:**
   - Adjust quantities with `+` / `-` or direct input (capped at available non-expired stock).
   - Apply **per-item discounts** or an **invoice-level discount**.
3. **Customer & Payment:**
   - Select **Walk-in Customer** (must pay full total) or a **Registered Customer** (supports partial payment; the remainder is tracked as customer due).
4. **FEFO Deduction:**
   - When you complete a sale, MediStock automatically deducts stock from **non-expired batches with the earliest expiry date first** (**First-Expired, First-Out**), splitting across multiple batches if needed.
   - Generates a sequential invoice number, records `sale` stock movements, logs customer payment (if any), and opens the printable invoice.

---

## 10. Sales & Printable Invoices

Routes: `/sales` and `/invoices/$saleId`

- Browse paginated sales history with invoice number, date/time, customer, staff member, discount, total, paid amount, and payment status (`Paid` / `Partial` / `Due`).
- Open any invoice (`/invoices/$saleId`) to view grouped medicine line items, batch numbers, totals, and use the **Print** button (print-optimized layout hides sidebars and navigation).

---

## 11. Customers & Due Ledgers

Route: `/customers`

- Add and edit customer profiles (**Name**, **Phone**, **Email**, **Address**).
- View **Total Bought**, **Total Paid**, and **Due** per customer.
- Inspect customer purchase/payment history and record **Receive Payment** entries to settle outstanding dues.

---

## 12. Reports & Analytics

Route: `/reports` *(Admin & Pharmacist only)*

- Filter by custom **From / To** date range.
- **Sales & Profit Report:** Daily revenue, cost of goods sold (COGS), gross profit, and invoice counts.
- **Purchases Report:** Daily received purchase totals (net of returns).
- **Stock Valuation Report:** Current non-expired stock value per medicine.
- **Expiry Report:** Expired batches and batches expiring within 90 days with cost value at risk.

---

## 13. User Management & Activity Logs

Route: `/users` *(Admin only)*

- **Staff Tab:** View all registered accounts, see who is waiting for approval, and assign or change roles (`Admin`, `Pharmacist`, `Salesman`) or remove a non-last-admin role.
  - *Safety guard:* The system prevents removing or demoting the last remaining Admin.
- **Permissions Tab:** Built-in reference table of role capabilities.
- **Activity Log Tab:** Audit trail of user actions (sales, purchases, stock changes, medicine/supplier/customer edits, payments).

---

## 14. Settings, Backup & Restore

Route: `/settings`

### Profile Settings
- Any signed-in user can update their **Full Name**.

### JSON Backup & Restore *(Admin only)*
- **Download Backup:** Exports all pharmacy tables (`categories`, `medicines`, `batches`, `suppliers`, `customers`, `purchases`, `purchase_items`, `supplier_payments`, `sales`, `sale_items`, `customer_payments`, `stock_movements`) into a timestamped `medistock-backup-YYYY-MM-DD.json` file.
- **Restore from File:** Restores `categories`, `medicines`, `suppliers`, and `customers` from a MediStock JSON backup (upserts existing entries and adds missing ones without deleting records or altering stock/sales/purchases).

### Direct SQLite3 Database Backup
- Because all data lives in **`data/medistock.sqlite3`**, you can also back up your entire pharmacy state (including users, roles, batches, and invoices) by copying the `data/` folder while the server is stopped.

---

## 15. Troubleshooting & FAQ

**Q: `npm install` or `npm run dev` fails on Windows PowerShell with `cannot be loaded because running scripts is disabled`.**  
**A:** Use `npm.cmd` instead of `npm` (e.g., `npm.cmd install`, `npm.cmd run dev`, `npm.cmd test`).

**Q: Will clearing my browser cache delete my data?**  
**A:** No. All data is stored on disk in `data/medistock.sqlite3`. Refreshing the page reloads your data from the SQLite3 file.

**Q: I forgot my password or want to reset the database completely.**  
**A:** Stop the dev server (`Ctrl+C`), delete or rename the `data/` folder, and restart `npm run dev`. The next account you register will become the new Admin.

**Q: Why does a newly created second account say "Waiting for approval"?**  
**A:** Only the first account is auto-assigned `Admin`. An existing Admin must sign in, open **User Management** (`/users`), and assign a role to the new account.
