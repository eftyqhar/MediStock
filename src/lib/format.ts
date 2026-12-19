import { format, parseISO } from "date-fns";

export function money(n: number | null | undefined): string {
  return "৳ " + Number(n ?? 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
}

export function timeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

export function fmtDate(s: string | null | undefined): string {
  if (!s) return "—";
  return format(parseISO(s), "MMM d, yyyy");
}

export function fmtDateTime(s: string | null | undefined): string {
  if (!s) return "—";
  return format(parseISO(s), "MMM d, h:mm a");
}

export function isoDay(d: Date): string {
  return format(d, "yyyy-MM-dd");
}

export function errMsg(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === "object" && e !== null && "message" in e) return String(e.message);
  return "Something went wrong. Please try again.";
}

export function num(v: string): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}
