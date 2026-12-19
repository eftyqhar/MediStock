import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Download, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, PageHeader, Panel } from "@/components/page";
import { must, useAction } from "@/hooks/use-action";
import { offlineDb as supabase } from "@/lib/offline-db";
import { buildBackup, restoreBackup } from "@/lib/backup";
import { isoDay } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { ROLE_LABEL } from "@/lib/roles";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => pageHead("Settings", "Your profile, and backup and restore for Admins."),
  component: Settings,
});

function Settings() {
  const { user, role } = Route.useRouteContext();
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
      <PageHeader title="Settings" />
      <Panel className="p-6">
        <h2 className="text-lg font-bold">Your profile</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {user.email} · {role ? ROLE_LABEL[role] : "No role"}
        </p>
        <form onSubmit={saveName} className="mt-4 flex flex-wrap items-end gap-3">
          <Field label="Full name" htmlFor="s-name" className="min-w-60 flex-1">
            <Input id="s-name" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Button type="submit" disabled={busy}>
            Save
          </Button>
        </form>
      </Panel>

      {role === "admin" && (
        <Panel className="p-6">
          <h2 className="text-lg font-bold">Backup & Restore</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Download a file with all your medicines, stock, suppliers, customers, purchases and sales. Restoring
            a file brings back your medicines, categories, suppliers and customers; it never deletes anything
            and does not change stock, sales or purchases.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button onClick={() => void download()} disabled={busy}>
              <Download className="size-4" /> Download backup
            </Button>
            <Button variant="outline" onClick={() => fileRef.current?.click()} disabled={busy}>
              <Upload className="size-4" /> Restore from file
            </Button>
            <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" aria-label="Backup file" onChange={(e) => void restore(e)} />
          </div>
        </Panel>
      )}
    </div>
  );
}
