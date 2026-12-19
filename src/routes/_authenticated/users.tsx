import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Check, Minus } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyRow, PageHeader, Panel, Pill } from "@/components/page";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { must, useAction } from "@/hooks/use-action";
import { offlineDb as supabase } from "@/lib/offline-db";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { pageHead } from "@/lib/head";
import { usersQuery } from "@/lib/queries";
import { ADMINS, ALL_STAFF, PERMISSIONS, ROLE_LABEL, requireRole, type Role } from "@/lib/roles";

export const Route = createFileRoute("/_authenticated/users")({
  head: () => pageHead("User Management", "Staff accounts, roles, permissions and the activity log."),
  beforeLoad: ({ context }) => requireRole(context.role, ADMINS),
  loader: ({ context }) => context.queryClient.ensureQueryData(usersQuery()),
  component: Users,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function Users() {
  const { user } = Route.useRouteContext();
  const { data } = useSuspenseQuery(usersQuery());
  const { run, busy } = useAction();
  const waiting = data.users.filter((u) => !u.role).length;

  function setRole(userId: string, value: string) {
    void run(async () => {
      if (value === "none") {
        must(await supabase.from("user_roles").delete().eq("user_id", userId));
      } else {
        must(await supabase.from("user_roles").upsert({ user_id: userId, role: value as Role }, { onConflict: "user_id" }));
      }
    }, "Role updated");
  }

  return (
    <div>
      <PageHeader
        title="User Management"
        description={waiting ? `${waiting} new sign-up${waiting > 1 ? "s are" : " is"} waiting for a role.` : "Give each staff member the right role."}
      />
      <Tabs defaultValue="staff">
        <TabsList>
          <TabsTrigger value="staff">Staff</TabsTrigger>
          <TabsTrigger value="permissions">Permissions</TabsTrigger>
          <TabsTrigger value="activity">Activity Log</TabsTrigger>
        </TabsList>

        <TabsContent value="staff">
          <Panel>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Joined</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-48">Role</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.users.map((u) => (
                  <TableRow key={u.id}>
                    <TableCell className="font-semibold">
                      {u.full_name || "—"} {u.id === user.id && <span className="text-xs font-normal text-muted-foreground">(you)</span>}
                    </TableCell>
                    <TableCell>{u.email}</TableCell>
                    <TableCell>{fmtDate(u.created_at)}</TableCell>
                    <TableCell>{u.role ? <Pill tone="success">Active</Pill> : <Pill tone="warning">Waiting for approval</Pill>}</TableCell>
                    <TableCell>
                      <Select value={u.role ?? "none"} disabled={busy} onValueChange={(v) => setRole(u.id, v)}>
                        <SelectTrigger aria-label={`Role for ${u.full_name || u.email}`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">No access</SelectItem>
                          {ALL_STAFF.map((r) => (
                            <SelectItem key={r} value={r}>
                              {ROLE_LABEL[r]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Panel>
        </TabsContent>

        <TabsContent value="permissions">
          <Panel>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Area</TableHead>
                  {ALL_STAFF.map((r) => (
                    <TableHead key={r} className="text-center">
                      {ROLE_LABEL[r]}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {PERMISSIONS.map((p) => (
                  <TableRow key={p.area}>
                    <TableCell className="font-medium">{p.area}</TableCell>
                    {ALL_STAFF.map((r) => (
                      <TableCell key={r} className="text-center">
                        {p.roles.includes(r) ? (
                          <Check className="mx-auto size-4 text-success" aria-label="Allowed" />
                        ) : (
                          <Minus className="mx-auto size-4 text-muted-foreground" aria-label="Not allowed" />
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Panel>
        </TabsContent>

        <TabsContent value="activity">
          <Panel>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>When</TableHead>
                  <TableHead>Who</TableHead>
                  <TableHead>What</TableHead>
                  <TableHead>Details</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.logs.length === 0 && <EmptyRow colSpan={4}>No activity yet.</EmptyRow>}
                {data.logs.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell className="whitespace-nowrap">{fmtDateTime(l.created_at)}</TableCell>
                    <TableCell className="font-medium">{l.user_name}</TableCell>
                    <TableCell>{l.action}</TableCell>
                    <TableCell className="text-muted-foreground">{l.details || "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Panel>
        </TabsContent>
      </Tabs>
    </div>
  );
}
