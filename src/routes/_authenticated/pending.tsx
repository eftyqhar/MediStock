import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { offlineDb } from "@/lib/offline-db";

export const Route = createFileRoute("/_authenticated/pending")({
  head: () => ({
    meta: [
      { title: "Waiting for approval — MediStock" },
      { name: "description", content: "Your MediStock account is waiting for an Admin to approve it." },
      { property: "og:title", content: "Waiting for approval — MediStock" },
      { property: "og:description", content: "Your MediStock account is waiting for an Admin to approve it." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Pending,
});

function Pending() {
  const { user } = Route.useRouteContext();
  const router = useRouter();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  async function check() {
    await queryClient.invalidateQueries({ queryKey: ["me"] });
    await router.invalidate();
  }

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await offlineDb.auth.signOut();
    void navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="grid min-h-screen place-items-center bg-background px-4">
      <div className="w-full max-w-md rounded-2xl border bg-card p-8 text-center shadow-card">
        <div className="mx-auto grid size-14 place-items-center rounded-full bg-warning-soft">
          <Clock className="size-7 text-warning" />
        </div>
        <h1 className="mt-5 text-xl font-extrabold">Waiting for approval</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Your account ({user.email}) has been created. An Admin needs to give you a role before you
          can use MediStock.
        </p>
        <div className="mt-6 flex justify-center gap-2">
          <Button onClick={() => void check()}>Check again</Button>
          <Button variant="outline" onClick={() => void signOut()}>
            Sign out
          </Button>
        </div>
      </div>
    </div>
  );
}
