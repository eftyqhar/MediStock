import { redirect } from "@tanstack/react-router";

export type Role = "admin" | "pharmacist" | "salesman";

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Admin",
  pharmacist: "Pharmacist",
  salesman: "Salesman",
};

export const ALL_STAFF: readonly Role[] = ["admin", "pharmacist", "salesman"];
export const MANAGERS: readonly Role[] = ["admin", "pharmacist"];
export const ADMINS: readonly Role[] = ["admin"];

export function canManage(role: Role | null): boolean {
  return role === "admin" || role === "pharmacist";
}

/** Page-level check only. The database enforces the same rules for every read and write. */
export function requireRole(role: Role | null, allowed: readonly Role[]): void {
  if (!role || !allowed.includes(role)) throw redirect({ to: "/dashboard" });
}

export const PERMISSIONS: { area: string; roles: readonly Role[] }[] = [
  { area: "Dashboard", roles: ALL_STAFF },
  { area: "Point of Sale", roles: ALL_STAFF },
  { area: "Sales & Invoices", roles: ALL_STAFF },
  { area: "Customers", roles: ALL_STAFF },
  { area: "View medicines", roles: ALL_STAFF },
  { area: "Add / edit medicines & categories", roles: MANAGERS },
  { area: "Inventory & Batches", roles: MANAGERS },
  { area: "Suppliers", roles: MANAGERS },
  { area: "Purchases", roles: MANAGERS },
  { area: "Reports", roles: MANAGERS },
  { area: "User Management & Activity Log", roles: ADMINS },
  { area: "Backup & Restore", roles: ADMINS },
];
