import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { errMsg } from "@/lib/format";
import { friendly } from "@/lib/queries";

/** Throws when a database call reports an error. */
export function must(res: { error: { message: string } | null }): void {
  if (res.error) throw new Error(res.error.message);
}

/** Runs a save, shows the outcome, and refreshes every list on screen. */
export function useAction() {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<void>, success?: string): Promise<boolean> {
    setBusy(true);
    try {
      await fn();
      await queryClient.invalidateQueries();
      if (success) toast.success(success);
      return true;
    } catch (e) {
      toast.error(friendly(errMsg(e)));
      return false;
    } finally {
      setBusy(false);
    }
  }

  return { run, busy };
}
