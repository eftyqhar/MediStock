import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/page";
import { money, num } from "@/lib/format";

export type PartyForm = {
  id: string | null;
  name: string;
  contact_person: string;
  phone: string;
  email: string;
  address: string;
};

export const blankParty: PartyForm = { id: null, name: "", contact_person: "", phone: "", email: "", address: "" };

export function PartyDialog({
  kind,
  form,
  busy,
  onClose,
  onSave,
}: {
  kind: "supplier" | "customer";
  form: PartyForm | null;
  busy: boolean;
  onClose: () => void;
  onSave: (form: PartyForm) => void;
}) {
  const [draft, setDraft] = useState<PartyForm>(blankParty);
  useEffect(() => {
    if (form) setDraft(form);
  }, [form]);

  function submit(e: FormEvent) {
    e.preventDefault();
    const name = draft.name.trim();
    if (!name) {
      toast.error("Name is required");
      return;
    }
    const email = draft.email.trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      toast.error("Enter a valid email address");
      return;
    }
    onSave({
      id: draft.id,
      name: name.slice(0, 150),
      contact_person: draft.contact_person.trim().slice(0, 150),
      phone: draft.phone.trim().slice(0, 40),
      email: email.slice(0, 255),
      address: draft.address.trim().slice(0, 300),
    });
  }

  return (
    <Dialog open={form !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {draft.id ? "Edit" : "Add"} {kind}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" htmlFor="p-name" className="sm:col-span-2">
            <Input id="p-name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
          </Field>
          {kind === "supplier" && (
            <Field label="Contact person" htmlFor="p-contact" className="sm:col-span-2">
              <Input id="p-contact" value={draft.contact_person} onChange={(e) => setDraft({ ...draft, contact_person: e.target.value })} />
            </Field>
          )}
          <Field label="Phone" htmlFor="p-phone">
            <Input id="p-phone" value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} />
          </Field>
          <Field label="Email" htmlFor="p-email">
            <Input id="p-email" type="email" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} />
          </Field>
          <Field label="Address" htmlFor="p-address" className="sm:col-span-2">
            <Input id="p-address" value={draft.address} onChange={(e) => setDraft({ ...draft, address: e.target.value })} />
          </Field>
          <DialogFooter className="sm:col-span-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function PaymentDialog({
  title,
  party,
  busy,
  onClose,
  onPay,
}: {
  title: string;
  party: { id: string; name: string; due: number } | null;
  busy: boolean;
  onClose: () => void;
  onPay: (amount: number, note: string) => void;
}) {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  useEffect(() => {
    if (party) {
      setAmount(party.due > 0 ? String(party.due) : "");
      setNote("");
    }
  }, [party]);

  function submit(e: FormEvent) {
    e.preventDefault();
    const value = Math.round(num(amount) * 100) / 100;
    if (value <= 0) {
      toast.error("Enter an amount above zero");
      return;
    }
    onPay(value, note.trim().slice(0, 200));
  }

  return (
    <Dialog open={party !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {party?.name} · current due {money(party?.due ?? 0)}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4">
          <Field label="Amount (৳)" htmlFor="pay-amount">
            <Input id="pay-amount" type="number" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </Field>
          <Field label="Note (optional)" htmlFor="pay-note">
            <Input id="pay-note" value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <DialogFooter>
            <Button type="submit" disabled={busy}>
              Save payment
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
