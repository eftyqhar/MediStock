import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  BarChart3,
  Boxes,
  ChevronDown,
  FileText,
  Home,
  Languages,
  LayoutGrid,
  LogOut,
  Menu,
  Pill,
  Search,
  Settings,
  ShoppingBag,
  ShoppingCart,
  Truck,
  UserCog,
  Users,
} from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/logo";
import { useAuth } from "@/hooks/use-auth";
import { offlineDb } from "@/lib/offline-db";
import { NAV_BN, ROLE_BN, useLang } from "@/lib/i18n";
import { ADMINS, ALL_STAFF, MANAGERS, ROLE_LABEL, canManage } from "@/lib/roles";
import { statsQuery } from "@/lib/queries";

const NAV = [
  { title: "Dashboard", to: "/dashboard", icon: Home, roles: ALL_STAFF },
  { title: "Point of Sale", to: "/pos", icon: ShoppingCart, roles: ALL_STAFF },
  { title: "Medicines", to: "/medicines", icon: Pill, roles: ALL_STAFF },
  { title: "Categories", to: "/categories", icon: LayoutGrid, roles: MANAGERS },
  { title: "Inventory & Batches", to: "/inventory", icon: Boxes, roles: MANAGERS },
  { title: "Suppliers", to: "/suppliers", icon: Truck, roles: MANAGERS },
  { title: "Purchases", to: "/purchases", icon: ShoppingBag, roles: MANAGERS },
  { title: "Sales & Invoices", to: "/sales", icon: FileText, roles: ALL_STAFF },
  { title: "Customers", to: "/customers", icon: Users, roles: ALL_STAFF },
  { title: "Reports", to: "/reports", icon: BarChart3, roles: MANAGERS },
  { title: "User Management", to: "/users", icon: UserCog, roles: ADMINS },
  { title: "Settings", to: "/settings", icon: Settings, roles: ALL_STAFF },
] as const;

function AppSidebar() {
  const { role } = useAuth();
  const { t, isBn } = useLang();
  const { state, setOpenMobile } = useSidebar();
  const collapsed = state === "collapsed";
  const path = useRouterState({ select: (s) => s.location.pathname });

  return (
    <Sidebar collapsible="icon" className="print:hidden">
      <SidebarHeader className="px-4 py-5 group-data-[collapsible=icon]:px-2">
        <Logo compact={collapsed} />
      </SidebarHeader>
      <SidebarContent className="px-2">
        <SidebarMenu className="gap-1">
          {NAV.filter((n) => role && (n.roles as readonly string[]).includes(role)).map((item) => {
            const active = path === item.to || path.startsWith(item.to + "/");
            return (
              <SidebarMenuItem key={item.to}>
                <SidebarMenuButton
                  asChild
                  isActive={active}
                  tooltip={isBn ? (NAV_BN[item.to] ?? item.title) : item.title}
                  className="h-11 gap-3 rounded-lg px-3 text-[15px] font-medium text-sidebar-foreground/85 data-[active=true]:bg-sidebar-primary data-[active=true]:font-semibold data-[active=true]:text-sidebar-primary-foreground"
                >
                  <Link to={item.to} onClick={() => setOpenMobile(false)}>
                    <item.icon className="size-5" />
                    <span>{isBn ? (NAV_BN[item.to] ?? item.title) : item.title}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
      </SidebarContent>
      {!collapsed && (
        <SidebarFooter className="p-4">
          <div className="rounded-xl bg-sidebar-accent px-4 py-4 text-sm font-semibold leading-snug text-sidebar-foreground">
            <svg viewBox="0 0 96 24" className="mb-2 h-5 w-24 text-[#2fd3a7]" aria-hidden="true">
              <path
                d="M0 12h22l6-9 8 18 7-13 4 4h49"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            {t("Healthy Community", "সুস্থ সমাজ")}
            <br />
            {t("Our Priority", "আমাদের অগ্রাধিকার")}
          </div>
        </SidebarFooter>
      )}
    </Sidebar>
  );
}

function Alerts() {
  const { role } = useAuth();
  const { t } = useLang();
  const { data } = useQuery({ ...statsQuery(), staleTime: 60_000 });
  const total = (data?.low_stock ?? 0) + (data?.expired ?? 0) + (data?.expiring_soon ?? 0);
  const to = canManage(role) ? "/inventory" : "/medicines";
  const rows = [
    { label: t("medicines low on stock", "টি ওষুধের স্টক কম"), value: data?.low_stock ?? 0 },
    { label: t("expired batches still in stock", "টি মেয়াদোত্তীর্ণ ব্যাচ স্টকে আছে"), value: data?.expired ?? 0 },
    { label: t("batches expiring within 60 days", "টি ব্যাচের মেয়াদ ৬০ দিনের মধ্যে শেষ হবে"), value: data?.expiring_soon ?? 0 },
  ];
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={t("Alerts", "সতর্কতা")}>
          <Bell className="size-5" />
          {total > 0 && (
            <span className="absolute -right-0.5 -top-0.5 grid min-w-5 place-items-center rounded-full bg-destructive px-1 text-[11px] font-bold leading-5 text-destructive-foreground">
              {total > 99 ? "99+" : total}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72">
        <div className="mb-2 text-sm font-semibold">{t("Alerts", "সতর্কতা")}</div>
        {total === 0 ? (
          <p className="text-sm text-muted-foreground">{t("Everything looks good.", "সবকিছু ঠিক আছে।")}</p>
        ) : (
          <ul className="grid gap-2 text-sm">
            {rows
              .filter((r) => r.value > 0)
              .map((r) => (
                <li key={r.label}>
                  <Link to={to} className="flex gap-2 rounded-md p-1 hover:bg-accent">
                    <span className="font-bold text-destructive">{r.value}</span>
                    <span>{r.label}</span>
                  </Link>
                </li>
              ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}

function TopBar() {
  const { user, role } = useAuth();
  const { isBn, toggleLang, t } = useLang();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [q, setQ] = useState("");

  function onSearch(e: FormEvent) {
    e.preventDefault();
    const term = q.trim();
    void navigate({ to: "/medicines", search: term ? { q: term } : {} });
  }

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await offlineDb.auth.signOut();
    void navigate({ to: "/auth", replace: true });
  }

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b bg-card px-3 sm:h-16 sm:gap-3 sm:px-4 print:hidden">
      <SidebarTrigger className="size-9 shrink-0" />
      <form onSubmit={onSearch} className="relative min-w-0 max-w-md flex-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("Search medicine…", "ওষুধ খুঁজুন…")}
          aria-label={t("Search medicine", "ওষুধ খুঁজুন")}
          className="h-9 rounded-xl border-transparent bg-muted pl-9 text-sm sm:h-10"
        />
      </form>
      <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={toggleLang}
          className="h-8 gap-1.5 rounded-full px-2.5 text-xs font-semibold"
          aria-label={t("Switch to Bangla", "ইংরেজিতে পরিবর্তন করুন")}
        >
          <Languages className="size-3.5" />
          <span>{isBn ? "EN" : "বাংলা"}</span>
        </Button>
        <Alerts />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="gap-2 px-2">
              <span className="grid size-8 place-items-center rounded-full bg-sidebar text-sm font-bold text-sidebar-foreground">
                {(user.name || user.email).slice(0, 1).toUpperCase()}
              </span>
              <span className="hidden max-w-32 truncate font-semibold sm:inline">{user.name}</span>
              <ChevronDown className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel>
              <div className="truncate">{user.name}</div>
              <div className="truncate text-xs font-normal text-muted-foreground">
                {role ? (isBn ? ROLE_BN[role] : ROLE_LABEL[role]) : t("No role", "রোল নেই")} · {user.email}
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link to="/settings">
                <Settings className="size-4" /> {t("Settings", "সেটিংস")}
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => void signOut()}>
              <LogOut className="size-4" /> {t("Sign out", "সাইন আউট")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}

function MobileBottomNav() {
  const { role } = useAuth();
  const { t } = useLang();
  const { setOpenMobile } = useSidebar();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const quickItems = [
    { title: t("Home", "হোম"), to: "/dashboard", icon: Home },
    { title: "POS", to: "/pos", icon: ShoppingCart },
    { title: t("Medicines", "ওষুধ"), to: "/medicines", icon: Pill },
    { title: t("Sales", "বিক্রয়"), to: "/sales", icon: FileText },
  ];

  if (!role) return null;

  return (
    <nav
      aria-label="Mobile quick navigation"
      className="fixed inset-x-0 bottom-0 z-30 flex h-16 items-center justify-around border-t bg-card/95 px-1 backdrop-blur md:hidden print:hidden"
    >
      {quickItems.map((item) => {
        const active = path === item.to || path.startsWith(item.to + "/");
        return (
          <Link
            key={item.to}
            to={item.to}
            className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-[11px] font-medium transition-colors ${
              active ? "text-primary font-semibold" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <item.icon className="size-5" />
            <span className="truncate">{item.title}</span>
          </Link>
        );
      })}
      <button
        type="button"
        onClick={() => setOpenMobile(true)}
        className="flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-[11px] font-medium text-muted-foreground hover:text-foreground"
      >
        <Menu className="size-5" />
        <span>{t("More", "আরো")}</span>
      </button>
    </nav>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full">
        <AppSidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar />
          <main className="flex-1 p-3 pb-20 sm:p-4 sm:pb-20 md:p-6 md:pb-6 print:p-0">{children}</main>
        </div>
        <MobileBottomNav />
      </div>
    </SidebarProvider>
  );
}
