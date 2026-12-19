import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Field } from "@/components/page";
import { Logo } from "@/components/logo";
import { offlineDb } from "@/lib/offline-db";
import { errMsg } from "@/lib/format";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in — MediStock" },
      { name: "description", content: "Sign in to your pharmacy's MediStock account." },
      { property: "og:title", content: "Sign in — MediStock" },
      { property: "og:description", content: "Sign in to your pharmacy's MediStock account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

const credentials = z.object({
  email: z.string().trim().email("Enter a valid email address").max(255),
  password: z.string().min(8, "Password must be at least 8 characters").max(72),
});
const nameSchema = z.string().trim().min(1, "Enter your name").max(100);

type Mode = "signin" | "signup";

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  // Already signed in: go to the app.
  useEffect(() => {
    void offlineDb.auth.getSession().then(({ data }) => {
      if (data.session) void navigate({ to: "/dashboard", replace: true });
    });
  }, [navigate]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const parsed = credentials.safeParse({ email, password });
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Check your details");
      if (mode === "signup") {
        const fullName = nameSchema.safeParse(name);
        if (!fullName.success) throw new Error(fullName.error.issues[0]?.message ?? "Enter your name");
        const { error } = await offlineDb.auth.signUp({
          ...parsed.data,
          options: {
            data: { full_name: fullName.data },
          },
        });
        if (error) throw error;
        void navigate({ to: "/dashboard", replace: true });
        return;
      }
      const { error } = await offlineDb.auth.signInWithPassword(parsed.data);
      if (error) throw error;
      void navigate({ to: "/dashboard", replace: true });
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-sidebar p-10 text-sidebar-foreground lg:flex">
        <Logo />
        <div>
          <h2 className="max-w-md text-4xl font-extrabold leading-tight text-white">
            Smart Pharmacy.
            <br />
            Smarter Management.
          </h2>
          <p className="mt-4 max-w-md text-sidebar-foreground/75">
            Sell faster, never run out of stock, and catch expiring medicines before they cost you.
          </p>
        </div>
        <p className="text-sm text-sidebar-foreground/60">Manage • Track • Grow</p>
      </div>

      <div className="flex items-center justify-center bg-background px-4 py-10">
        <div className="w-full max-w-sm">
          <div className="mb-6 rounded-xl bg-sidebar p-4 lg:hidden">
            <Logo />
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight">Welcome to MediStock</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Offline mode — the first account created becomes the Admin.
          </p>

          <Tabs value={mode} onValueChange={(v) => setMode(v === "signup" ? "signup" : "signin")} className="mt-6">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="signin">Sign in</TabsTrigger>
              <TabsTrigger value="signup">Create account</TabsTrigger>
            </TabsList>
          </Tabs>

          <form onSubmit={onSubmit} className="mt-5 grid gap-4">
            {mode === "signup" && (
              <Field label="Full name" htmlFor="name">
                <Input id="name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
              </Field>
            )}
            <Field label="Email" htmlFor="email">
              <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
            </Field>
            <Field label="Password" htmlFor="password">
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
              />
            </Field>
            <Button type="submit" disabled={busy} className="h-10">
              {mode === "signin" ? "Sign in" : "Create account"}
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
