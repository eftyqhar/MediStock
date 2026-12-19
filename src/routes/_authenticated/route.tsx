import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { offlineDb as supabase } from "@/lib/offline-db";
import type { Role } from "@/lib/roles";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ context, location }) => {
    const { data } = await supabase.auth.getUser();
    const authUser = data.user;
    if (!authUser) throw redirect({ to: "/auth" });

    const me = await context.queryClient.fetchQuery({
      queryKey: ["me", authUser.id],
      staleTime: 30_000,
      queryFn: async () => {
        const [role, profile] = await Promise.all([
          supabase.from("user_roles").select("role").eq("user_id", authUser.id).maybeSingle(),
          supabase.from("profiles").select("full_name").eq("id", authUser.id).maybeSingle(),
        ]);
        if (role.error) throw new Error(role.error.message);
        return { role: role.data?.role ?? null, name: profile.data?.full_name ?? "" };
      },
    });

    const role: Role | null = me.role;
    if (!role && location.pathname !== "/pending") throw redirect({ to: "/pending" });
    if (role && location.pathname === "/pending") throw redirect({ to: "/dashboard" });

    const email = authUser.email ?? "";
    return {
      role,
      user: { id: authUser.id, email, name: me.name || email.split("@")[0] || "User" },
    };
  },
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  const { role } = Route.useRouteContext();
  if (!role) return <Outlet />;
  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}
