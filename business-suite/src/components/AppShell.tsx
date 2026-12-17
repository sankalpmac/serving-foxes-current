import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { AppNotificationBell } from "@/components/AppNotificationBell";
import { EmailApprovalNavCount } from "@/components/EmailApprovalNavCount";
import { InboundNavBadge } from "@/components/InboundInbox";
import { GraduationCap, Headset, Star, Bell, Workflow, ChartNoAxesCombined, ContactRound, BarChart3, CalendarClock, Clock, LayoutDashboard, MailSearch, Users, ShieldCheck, LogOut, Loader2, PanelLeftClose, PanelLeftOpen, type LucideProps } from "lucide-react";
import { WhatsAppIcon } from "@/components/WhatsAppIcon";
import { GmailIcon } from "@/components/GmailIcon";

import { AttendanceAlerts } from "@/components/AttendanceAlerts";
import { AttendanceGate } from "@/components/AttendanceGate";
import { WorkTimer } from "@/components/WorkTimer";
import { useMyShift } from "@/hooks/useMyShift";
import { useEffect, useState, type ReactNode, type ComponentType } from "react";

import { useAuth } from "@/hooks/useAuth";
import { useWarmFlowAccess } from "@/hooks/useWarmFlowAccess";
import { useInterestedLeadsAccess } from "@/hooks/useInterestedLeadsAccess";
import { useMemberReminders } from "@/hooks/useMemberReminders";
import { useFollowUpSync } from "@/hooks/useFollowUpSync";
import { FollowUpQuickAccess } from "@/components/FollowUpQuickAccess";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { canAccess, homePath, ROLE_LABEL, type ModuleKey } from "@/lib/roles";
import logoAsset from "@/assets/serving-foxes-logo.png";
import markAsset from "@/assets/serving-foxes-mark.png";

type NavItem = { to: string; label: string; icon: ComponentType<LucideProps>; module: ModuleKey };

const NAV: NavItem[] = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, module: "dashboard" },
  { to: "/lms", label: "Learning", icon: GraduationCap, module: "lms" },
  { to: "/marketing", label: "Prospects", icon: ContactRound, module: "marketing" },
  { to: "/reminders", label: "Follow-ups", icon: Bell, module: "performance" },
  { to: "/whatsapp", label: "WhatsApp", icon: WhatsAppIcon, module: "marketing" },
  { to: "/email-templates", label: "Configure email templates", icon: GmailIcon, module: "marketing" },
  { to: "/support", label: "Customer Support", icon: Headset, module: "support" },
  { to: "/approvals", label: "Email approvals", icon: ShieldCheck, module: "email-approvals" },
  { to: "/interested-leads", label: "Interested leads", icon: Star, module: "interested-leads" },
  { to: "/new-companies", label: "Warm Flow", icon: Workflow, module: "new-companies" },
  { to: "/performance", label: "My Performance", icon: ChartNoAxesCombined, module: "performance" },
  { to: "/hiring", label: "Hiring", icon: Users, module: "hiring" },
  { to: "/email-finder", label: "Email Finder", icon: MailSearch, module: "email-finder" },
  { to: "/analytics", label: "Data Analytics", icon: BarChart3, module: "analytics" },
  { to: "/attendance", label: "Attendance", icon: Clock, module: "attendance" },
  { to: "/my-attendance", label: "My Attendance", icon: CalendarClock, module: "my-attendance" },
  { to: "/admin", label: "Admin", icon: ShieldCheck, module: "admin" },
];

const PATH_MODULE: Record<string, ModuleKey> = Object.fromEntries(NAV.map((n) => [n.to, n.module]));

function FullScreenLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <Loader2 className="size-6 animate-spin text-muted-foreground" />
    </div>
  );
}

export function AppShell({
  children,
  title,
  subtitle,
  actions,
  readOnly = false,
}: {
  children: ReactNode;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  readOnly?: boolean;
}) {
  const { user, profile, role, loading, signOut, memberError } = useAuth();
  const warmFlow = useWarmFlowAccess();
  const interested = useInterestedLeadsAccess();
  const shift = useMyShift();
  useFollowUpSync();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  // Read the saved preference synchronously so the sidebar never flashes
  // open on remount (every route renders its own AppShell).
  const [collapsed, setCollapsed] = useState(
    () => typeof window !== "undefined" && window.localStorage.getItem("sf-sidebar-collapsed") === "1",
  );

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      window.localStorage.setItem("sf-sidebar-collapsed", next ? "1" : "0");
      return next;
    });
  };

  useEffect(() => {
    if (loading) return undefined;
    if (!user) {
      void navigate({ to: "/auth" });
      return undefined;
    }
    if (profile && profile.status !== "approved") {
      void navigate({ to: "/pending" });
      return undefined;
    }
    if (!profile) {
      // Wait while account checks retry; only a real missing/unapproved profile goes to Pending.
      if (memberError) return undefined;
      const timer = setTimeout(() => void navigate({ to: "/pending" }), 35000);
      return () => clearTimeout(timer);
    }
    const pageModule = PATH_MODULE[pathname];
    if (pageModule === 'new-companies' && warmFlow.isPending) return undefined;
    if (pageModule === 'interested-leads' && interested.isPending) return undefined;
    if (pageModule && !canAccess(role, pageModule, warmFlow.data === true, interested.data === true)) {
      void navigate({ to: homePath(role) });
    }
    return undefined;
  }, [loading, user, profile, role, pathname, navigate, warmFlow.isPending, warmFlow.data, interested.isPending, interested.data, memberError]);

  if (loading || !user || !profile || profile.status !== "approved") {
    return <FullScreenLoader />;
  }
  const pageModule = PATH_MODULE[pathname];
  if (pageModule && !canAccess(role, pageModule, warmFlow.data === true, interested.data === true)) {
    return <FullScreenLoader />;
  }

  const items = NAV.filter((item) => item.module !== "email-finder" && canAccess(role, item.module, warmFlow.data === true, interested.data === true));
  // Everyone except Admin must be logged in to Attendance to use any page,
  // except My Attendance, which they can always open to check their history.
  const gated = !readOnly && shift.enabled && !shift.loading && !shift.open && pathname !== "/my-attendance";

  return (
    <div className="workspace-shell flex min-h-screen bg-background" data-page={pageModule} data-messaging={pathname === "/email-templates" || pathname === "/whatsapp" ? "true" : undefined}>
      <aside
        suppressHydrationWarning
        className={cn(
          "sticky top-0 hidden h-screen shrink-0 flex-col overflow-y-auto bg-sidebar px-3 py-5 text-sidebar-foreground transition-[width] duration-200 md:flex",
          collapsed ? "w-16 items-center" : "w-60",
        )}
      >
        <div className={cn("w-full pb-6", collapsed ? "px-1" : "px-3")}>
          {collapsed ? (
            <div className="flex flex-col items-center gap-3">
              <button
                type="button"
                onClick={toggleCollapsed}
                aria-label="Expand sidebar"
                title="Expand sidebar"
                className="rounded-md p-1.5 text-sidebar-foreground/70 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
              >
                <PanelLeftOpen className="size-4" />
              </button>
              <img src={markAsset} alt="Serving Foxes" className="size-8" />
            </div>
          ) : (
            <>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <img src={logoAsset} alt="Serving Foxes" className="h-9 w-auto" />
                  <p className="mt-1.5 text-xs text-sidebar-foreground/60">Operations workspace</p>
                </div>
                <button
                  type="button"
                  onClick={toggleCollapsed}
                  aria-label="Collapse sidebar"
                  title="Collapse sidebar"
                  className="rounded-md p-1.5 text-sidebar-foreground/60 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                >
                  <PanelLeftClose className="size-4" />
                </button>
              </div>
            </>
          )}
        </div>
        <nav className={cn("flex flex-1 flex-col gap-1", collapsed && "items-center")}>
          {items.map((item) => {
            const active = pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                title={item.label}
                className={cn(
                  "flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                  collapsed && "w-10 justify-center px-0",
                  active
                    ? "bg-sidebar-primary text-sidebar-primary-foreground"
                    : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                )}
              >
                <item.icon strokeWidth={2.75} className={cn("size-4 shrink-0",!active && (item.module==='performance'||item.to==='/whatsapp'?"text-success":item.module==='analytics'||item.module==='hiring'?"text-chart-5":"text-chart-3"))} />
                {!collapsed && item.label}
                {item.to === "/approvals" ? <EmailApprovalNavCount /> : null}
                {!collapsed && item.to === "/marketing" ? <InboundNavBadge /> : null}
                {!collapsed && item.to === "/reminders" ? <ReminderNavCount /> : null}
              </Link>
            );
          })}
        </nav>
        <div className={cn("w-full border-t border-sidebar-border pt-3", collapsed && "flex flex-col items-center")}>
          {collapsed ? (
            <button
              type="button"
              onClick={() => {
                void signOut().then(() => navigate({ to: "/auth" }));
              }}
              aria-label="Sign out"
              title={`Sign out (${profile.email})`}
              className="flex items-center justify-center rounded-md p-2 text-sidebar-foreground/80 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
            >
              <LogOut className="size-4" />
            </button>
          ) : (
            <>
              <p className="truncate px-3 text-xs text-sidebar-foreground/70">{profile.email}</p>
              <p className="px-3 pb-2 text-xs text-sidebar-foreground/50">
                {ROLE_LABEL[role]}
              </p>
              <button
                onClick={() => {
                  void signOut().then(() => navigate({ to: "/auth" }));
                }}
                className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm text-sidebar-foreground/80 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
              >
                <LogOut className="size-4" /> Sign out
              </button>
            </>
          )}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="workspace-header flex flex-wrap items-center justify-between gap-3 border-b border-border bg-card px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="workspace-page-icon flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">{(() => {const Icon=NAV.find(n=>n.to===pathname)?.icon??LayoutDashboard;return <Icon strokeWidth={2.75} className="size-5"/>;})()}</span>
            <div><h1 className="text-xl font-semibold">{title}</h1>
            {subtitle ? <p className="text-sm text-muted-foreground">{subtitle}</p> : null}
            </div>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {!gated && actions}
            {!readOnly && !gated && !shift.loading ? <FollowUpQuickAccess /> : null}
            {!readOnly && <AppNotificationBell />}
            {!readOnly && (role === "admin" || role === "hr_consultant") && <AttendanceAlerts />}
            {!readOnly && shift.enabled && <WorkTimer />}
            <div className="flex min-w-0 flex-wrap items-center gap-2 md:hidden">
              {items.map((item) => (
                <Button key={item.to} asChild variant="ghost" size="sm">
                  <Link to={item.to} title={item.label}>
                    <item.icon strokeWidth={2.75} className="size-4" />
                    {item.to === "/approvals" ? <EmailApprovalNavCount /> : null}
                  </Link>
                </Button>
              ))}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  void signOut().then(() => navigate({ to: "/auth" }));
                }}
              >
                <LogOut className="size-4" />
              </Button>
            </div>
          </div>
        </header>
        <main className="workspace-content min-w-0 flex-1 p-4 sm:p-5">
          {!readOnly && shift.loading ? (
            <div className="flex min-h-[40vh] items-center justify-center">
              <Loader2 className="size-6 animate-spin text-muted-foreground" />
            </div>
          ) : gated ? (
            <AttendanceGate />
          ) : (
            children
          )}
        </main>
      </div>
    </div>
  );
}

function ReminderNavCount() {
  const {user}=useAuth();
  const {data}=useMemberReminders(user?.id??'');
  const due=data?.counts.due??0;
  return due>0?<span className="ml-auto rounded bg-sidebar-accent px-1.5 text-xs tabular-nums text-sidebar-accent-foreground">{due}</span>:null;
}
