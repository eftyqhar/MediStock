import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Download, Languages, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, PageHeader, Panel } from "@/components/page";
import { must, useAction } from "@/hooks/use-action";
import { offlineDb as supabase } from "@/lib/offline-db";
import { buildBackup, restoreBackup } from "@/lib/backup";
import { isoDay } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { ROLE_BN, useLang } from "@/lib/i18n";
import { ROLE_LABEL } from "@/lib/roles";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => pageHead("Settings", "Your profile, and backup and restore for Admins."),
  component: Settings,
});

function Settings() {
  const { user, role } = Route.useRouteContext();
  const { lang, setLang, isBn, t } = useLang();
  const { run, busy } = useAction();
  const [name, setName] = useState(user.name);
  const fileRef = useRef<HTMLInputElement>(null);

  async function saveName(e: FormEvent) {
    e.preventDefault();
    const full_name = name.trim().slice(0, 100);
    if (!full_name) {
      toast.error("Enter your name");
      return;
    }
    await run(async () => {
      must(await supabase.from("profiles").update({ full_name }).eq("id", user.id));
    }, "Profile updated");
  }

  async function download() {
    await run(async () => {
      const blob = new Blob([await buildBackup()], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `medistock-backup-${isoDay(new Date())}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    }, "Backup downloaded");
  }

  async function restore(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 50 * 1024 * 1024) {
      toast.error("This file is too large to restore here.");
      return;
    }
    await run(async () => {
      const r = await restoreBackup(await file.text());
      toast.success(`Restored ${r.medicines} medicines, ${r.categories} categories, ${r.suppliers} suppliers and ${r.customers} customers`);
    });
  }

  return (
    <div className="grid max-w-3xl gap-5">
      <PageHeader title={t("Settings", "সেটিংস")} />
      <Panel className="p-6">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          <Languages className="size-5 text-primary" /> {t("Language / ভাষা", "ভাষা / Language")}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("Choose your preferred display language.", "আপনার পছন্দের ভাষা নির্বাচন করুন।")}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button type="button" variant={lang === "en" ? "default" : "outline"} onClick={() => setLang("en")}>
            English
          </Button>
          <Button type="button" variant={lang === "bn" ? "default" : "outline"} onClick={() => setLang("bn")}>
            বাংলা
          </Button>
        </div>
      </Panel>
      <Panel className="p-6">
        <h2 className="text-lg font-bold">{t("Your profile", "আপনার প্রোফাইল")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {user.email} · {role ? (isBn ? ROLE_BN[role] : ROLE_LABEL[role]) : t("No role", "রোল নেই")}
        </p>
        <form onSubmit={saveName} className="mt-4 flex flex-wrap items-end gap-3">
          <Field label={t("Full name", "পুরো নাম")} htmlFor="s-name" className="min-w-60 flex-1">
            <Input id="s-name" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Button type="submit" disabled={busy}>
            {t("Save", "সেভ করুন")}
          </Button>
        </form>
      </Panel>

      {role === "admin" && (
        <Panel className="p-6">
          <h2 className="text-lg font-bold">{t("Backup & Restore", "ব্যাকআপ ও রিস্টোর")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {t(
              "Download a file with all your medicines, stock, suppliers, customers, purchases and sales. Restoring a file brings back your medicines, categories, suppliers and customers; it never deletes anything and does not change stock, sales or purchases.",
              "আপনার সব ওষুধ, স্টক, সাপ্লায়ার, কাস্টমার, পারচেজ এবং সেলসের তথ্য একটি ফাইলে ডাউনলোড করুন। ফাইল থেকে রিস্টোর করলে ওষুধ, ক্যাটাগরি, সাপ্লায়ার ও কাস্টমার ফিরে আসবে; এটি কোনো কিছু মুছবে না।",
            )}
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button onClick={() => void download()} disabled={busy}>
              <Download className="size-4" /> {t("Download backup", "ব্যাকআপ ডাউনলোড")}
            </Button>
            <Button variant="outline" onClick={() => fileRef.current?.click()} disabled={busy}>
              <Upload className="size-4" /> {t("Restore from file", "ফাইল থেকে রিস্টোর")}
            </Button>
            <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" aria-label="Backup file" onChange={(e) => void restore(e)} />
          </div>
        </Panel>
      )}
    </div>
  );
}
