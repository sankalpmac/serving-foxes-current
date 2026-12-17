import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ContactRound, Users, PhoneCall, UserCheck } from "lucide-react";

import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { dashboardStats } from "@/lib/dashboard-stats";
import { MemberReminders } from "@/components/MemberReminders";
import { ProspectSchedulePanel } from "@/components/ProspectSchedulePanel";
import { ZextProCard } from "@/components/ZextProCard";

export const Route = createFileRoute("/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard — Serving Foxes Ops" },
      {
        name: "description",
        content: "Your assigned leads, follow-ups and prospect follow-up schedule in Serving Foxes.",
      },
      { property: "og:title", content: "Dashboard — Serving Foxes Ops" },
      {
        property: "og:description",
        content: "Stay on top of your assigned prospects, next conversations and follow-up schedule.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DashboardPage,
});

function StatCard({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: typeof ContactRound;
  label: string;
  value: number | string;
  hint?: string;
}) {
  return (
    <div className="border-b border-border py-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">{label}</p>
        <Icon className="size-4 text-primary" />
      </div>
      <p className="mt-2 font-display text-3xl font-semibold">{value}</p>
      {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function DashboardPage() {
  const { isAdmin, isApproved, role, user, profile } = useAuth();

  const stats = useQuery({
    queryKey: ["dashboard-stats", user?.id, role],
    enabled: isApproved && Boolean(user?.id),
    staleTime: 15_000,
    refetchInterval: 30_000,
    queryFn: async () => {
      if (!user) throw new Error("Sign in to see your assigned work.");
      return dashboardStats(supabase, user.id, role);
    },
  });
  const { data } = stats;
  const value = (count: number | null | undefined) => stats.isPending || stats.error ? "—" : (count ?? 0).toLocaleString();

  return (
    <AppShell
      title={`Hello${profile?.full_name ? `, ${profile.full_name.split(" ")[0]}` : ""}`}
      subtitle={isAdmin ? "Your workspace and assigned work" : "Your assigned work"}
    >
      <ZextProCard role={role} />
      {stats.error ? <div role="alert" className="mb-4 flex flex-wrap items-center gap-2 text-sm text-destructive">Couldn't load your assigned leads.<Button variant="outline" size="sm" onClick={() => void stats.refetch()}>Retry</Button></div> : null}
      <div className={isAdmin ? "grid gap-4 sm:grid-cols-2 xl:grid-cols-4" : "grid max-w-lg gap-4"}>
        {isAdmin ? (
          <StatCard icon={ContactRound} label="All leads" value={value(data?.leads)} />
        ) : null}
        <StatCard
          icon={PhoneCall}
          label="Leads assigned to me"
          value={value(data?.assigned)}
        />
        {isAdmin ? <StatCard icon={Users} label="Candidates" value={value(data?.candidates)} /> : null}
        {isAdmin ? (
          <StatCard
            icon={UserCheck}
            label="Access requests"
            value={value(data?.pending)}
            hint="Waiting for your approval"
          />
        ) : null}
      </div>

      <div className="my-5 flex flex-wrap gap-2">
        <Button asChild size="sm"><Link to="/marketing"><ContactRound className="size-4" />Open prospects</Link></Button>
        <Button asChild variant="outline" size="sm"><Link to="/reminders">Open follow-ups</Link></Button>
        {isAdmin ? (
          <Button asChild variant="outline" size="sm"><Link to="/hiring"><Users className="size-4" />Open hiring</Link></Button>
        ) : null}
      </div>
      {user ? <div className="space-y-6"><MemberReminders member={user.id} /><ProspectSchedulePanel member={user.id} canOpenLeads /></div> : null}
    </AppShell>
  );
}
