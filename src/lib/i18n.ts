import { useSyncExternalStore } from "react";

export type Lang = "en" | "bn";

const STORAGE_KEY = "medistock_lang";
const listeners = new Set<() => void>();

let currentLang: Lang = (() => {
  if (typeof window === "undefined") return "en";
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "bn" ? "bn" : "en";
  } catch {
    return "en";
  }
})();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): Lang {
  return currentLang;
}

function getServerSnapshot(): Lang {
  return "en";
}

export function setLang(lang: Lang) {
  if (currentLang === lang) return;
  currentLang = lang;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, lang);
      document.documentElement.lang = lang;
    } catch {
      // Ignore storage errors
    }
  }
  for (const fn of listeners) fn();
}

export function toggleLang() {
  setLang(currentLang === "en" ? "bn" : "en");
}

export function useLang() {
  const lang = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  return {
    lang,
    isBn: lang === "bn",
    setLang,
    toggleLang,
    t: (en: string, bn: string) => (lang === "bn" ? bn : en),
  };
}

export const NAV_BN: Record<string, string> = {
  "/dashboard": "ড্যাশবোর্ড",
  "/pos": "পয়েন্ট অব সেল",
  "/medicines": "ওষুধসমূহ",
  "/categories": "ক্যাটাগরি",
  "/inventory": "ইনভেন্টরি ও ব্যাচ",
  "/suppliers": "সাপ্লায়ার",
  "/purchases": "পারচেজ",
  "/sales": "সেলস ও ইনভয়েস",
  "/customers": "কাস্টমার",
  "/reports": "রিপোর্ট",
  "/users": "ইউজার ম্যানেজমেন্ট",
  "/settings": "সেটিংস",
};

export const ROLE_BN: Record<string, string> = {
  admin: "অ্যাডমিন",
  pharmacist: "ফার্মাসিস্ট",
  salesman: "সেলসম্যান",
};

export const PAGE_BN: Record<string, string> = {
  Categories: "ক্যাটাগরি",
  "Group your medicines so they're easier to find.": "ওষুধগুলো সহজে খুঁজে পেতে ক্যাটাগরিতে সাজান।",
  Customers: "কাস্টমার",
  "Customer profiles, what they bought and what they owe.": "কাস্টমারের তথ্য, ক্রয় ও বকেয়ার হিসাব।",
  "Inventory & Batches": "ইনভেন্টরি ও ব্যাচ",
  "Stock by batch, with expiry dates and every stock change.": "ব্যাচ অনুযায়ী স্টক, মেয়াদ এবং সব স্টক পরিবর্তনের হিসাব।",
  Medicines: "ওষুধসমূহ",
  "Every medicine you sell, with prices and current stock.": "বিক্রয়ের জন্য সব ওষুধ, মূল্য এবং বর্তমান স্টক।",
  Purchases: "পারচেজ",
  "Order from suppliers and add the stock batch by batch.": "সাপ্লায়ার থেকে অর্ডার করুন এবং ব্যাচ অনুযায়ী স্টক যোগ করুন।",
  Reports: "রিপোর্ট",
  "Sales & Invoices": "সেলস ও ইনভয়েস",
  "Every sale made, newest first.": "সব বিক্রয়ের তালিকা, নতুন থেকে পুরাতন।",
  Suppliers: "সাপ্লায়ার",
  "User Management": "ইউজার ম্যানেজমেন্ট",
  "Give each staff member the right role.": "প্রতিটি স্টাফকে সঠিক রোল প্রদান করুন।",
};
