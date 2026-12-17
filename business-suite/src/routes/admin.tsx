import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { createFileRoute } from "@tanstack/react-router";
import { Check, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { AppShell } from "@/components/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RolesGuide } from "@/components/RolesGuide";
import { GrowthSchemeAcknowledgements } from "@/components/GrowthSchemeAcknowledgements";
import { EmailTemplatesPanel } from "@/components/EmailTemplatesPanel";
import { WhatsAppTemplatePanel } from "@/components/WhatsAppTemplatePanel";
import { FollowUpSettings } from "@/components/FollowUpSettings";
import { InboundSettings } from "@/components/InboundSettings";
import { MonthlyContactReview } from '@/components/MonthlyContactReview';
import { CallApprovalQueue } from '@/components/CallApprovalQueue';
import { MemberProcessChecklist } from '@/components/MemberProcessChecklist';
import type { Process } from '@/lib/follow-up-engine';
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { ASSIGNABLE_ROLES, canChangeRole, ROLE_LABEL, roleFromRows, type AppRole } from "@/lib/roles";
import { listCallingAgents, saveCallingAgent } from "@/lib/voiso.functions";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Admin — Serving Foxes Ops" },
      {
        name: "description",
        content: "Approve sign-ups, assign roles and link callers to their phone system agent ID.",
      },
      { property: "og:title", content: "Admin — Serving Foxes Ops" },
      {
        property: "og:description",
        content: "Approve sign-ups and link callers to their phone agent ID.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  validateSearch: (search: Record<string, unknown>): { tab?: string } =>
    typeof search["tab"] === "string" ? { tab: search["tab"] } : {},
  component: AdminPage,
});

type ProfileRow = {
  id: string;
  email: string;
  full_name: string | null;
  status: string;
  voiso_user_id: string | null;
  created_at: string;
};

function statusBadge(status: string) {
  if (status === "approved") return <Badge className="bg-success text-success-foreground">Approved</Badge>;
  if (status === "rejected") return <Badge variant="destructive">Declined</Badge>;
  return <Badge variant="secondary">Pending</Badge>;
}

function AdminPage() {
  const { user, role: myRole } = useAuth();
  const { tab } = Route.useSearch();
  const queryClient = useQueryClient();
  const [agentDrafts, setAgentDrafts] = useState<Record<string, string>>({});
  const saveCallingAgentFn = useServerFn(saveCallingAgent);
  const listCallingAgentsFn = useServerFn(listCallingAgents);

  const callingAgents = useQuery({
    queryKey: ["calling-agents"],
    queryFn: () => listCallingAgentsFn(),
    enabled: myRole === "admin",
    staleTime: 30_000,
    retry: 1,
  });

  const { data: members = [], isLoading } = useQuery({
    queryKey: ["admin-profiles"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, email, full_name, status, voiso_user_id, created_at")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as ProfileRow[];
    },
  });

  const { data: roleMap = new Map<string, AppRole>() } = useQuery({
    queryKey: ["admin-roles"],
    queryFn: async () => {
      const { data, error } = await supabase.from("user_roles").select("user_id, role");
      if (error) throw error;
      const grouped = new Map<string, { role: string }[]>();
      for (const row of data ?? []) {
        grouped.set(row.user_id, [...(grouped.get(row.user_id) ?? []), { role: row.role }]);
      }
      return new Map([...grouped].map(([id, rows]) => [id, roleFromRows(rows)]));
    },
  });
  const roleOf = (id: string): AppRole => roleMap.get(id) ?? "member";

  const warmFlowAccess = useQuery({
    queryKey: ['admin-warm-flow-access'],
    enabled: myRole === 'admin',
    queryFn: async () => {
      const result = await supabase.from('warm_flow_access').select('user_id');
      if (result.error) throw result.error;
      return result.data;
    },
  });
  const setWarmFlowAccess = useMutation({
    mutationFn: async ({ id, allowed }: { id: string; allowed: boolean }) => {
      if (!user || myRole !== 'admin') throw new Error('Only Admin can change Warm Flow access');
      const result = allowed
        ? await supabase.from('warm_flow_access').upsert({ user_id: id, granted_by: user.id })
        : await supabase.from('warm_flow_access').delete().eq('user_id', id);
      if (result.error) throw result.error;
    },
    onSuccess: async (_result, values) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-warm-flow-access'] }),
        queryClient.invalidateQueries({ queryKey: ['warm-flow-access'] }),
      ]);
      toast.success(values.allowed ? 'Warm Flow access granted' : 'Warm Flow access removed');
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const interestedAccess = useQuery({
    queryKey: ['admin-interested-access'],
    enabled: myRole === 'admin',
    queryFn: async () => {
      const result = await supabase.from('interested_leads_access').select('user_id');
      if (result.error) throw result.error;
      return result.data;
    },
  });
  const setInterestedAccess = useMutation({
    mutationFn: async ({ id, allowed }: { id: string; allowed: boolean }) => {
      if (!user || myRole !== 'admin') throw new Error('Only Admin can change Interested leads access');
      const result = allowed
        ? await supabase.from('interested_leads_access').upsert({ user_id: id, granted_by: user.id })
        : await supabase.from('interested_leads_access').delete().eq('user_id', id);
      if (result.error) throw result.error;
    },
    onSuccess: async (_r, v) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-interested-access'] }),
        queryClient.invalidateQueries({ queryKey: ['interested-leads-access'] }),
      ]);
      toast.success(v.allowed ? 'Interested leads access granted' : 'Interested leads access removed');
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const memberProcesses=useQuery({queryKey:['admin-member-processes'],enabled:myRole==='admin',queryFn:async()=>{const r=await supabase.from('member_processes').select('*');if(r.error)throw r.error;return r.data;}});
  const setMemberProcess=useMutation({mutationFn:async({member,process,direction,active}:{member:string;process:Process;direction:'inbound'|'outbound';active:boolean})=>{const r=await supabase.rpc('set_member_process_track',{p_member:member,p_process:process,p_direction:direction,p_active:active});if(r.error)throw r.error;},onSuccess:()=>{void queryClient.invalidateQueries({queryKey:['admin-member-processes']});void queryClient.invalidateQueries({queryKey:['member-processes']});void queryClient.invalidateQueries({queryKey:['inbound-admin']});void queryClient.invalidateQueries({queryKey:['performance-schedule-prospects']});toast.success('Member process saved');},onError:e=>toast.error(e.message)});

  const setRole = useMutation({
    mutationFn: async ({ id, role }: { id: string; role: AppRole }) => {
      const { error } = await supabase.rpc("set_member_role", { p_user: id, p_role: role });
      if (error) throw error;
    },
    onSuccess: (_r, v) => {
      toast.success(`Role changed to ${ROLE_LABEL[v.role]}`);
      void queryClient.invalidateQueries({ queryKey: ["admin-roles"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const setStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: "approved" | "rejected" }) => {
      const { error } = await supabase
        .from("profiles")
        .update({
          status,
          approved_at: status === "approved" ? new Date().toISOString() : null,
          approved_by: status === "approved" ? (user?.id ?? null) : null,
        })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_result, variables) => {
      toast.success(variables.status === "approved" ? "Member approved" : "Sign-up declined");
      void queryClient.invalidateQueries({ queryKey: ["admin-profiles"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const saveAgentId = useMutation({
    mutationFn: async ({ id, agentId }: { id: string; agentId: string }) => {
      await saveCallingAgentFn({ data: { memberId: id, agentId } });
    },
    onSuccess: () => {
      toast.success("Phone agent ID saved");
      void queryClient.invalidateQueries({ queryKey: ["admin-profiles"] });
      void queryClient.invalidateQueries({ queryKey: ["agent-status"] });
      void queryClient.invalidateQueries({ queryKey: ["calling-status"] });
      void queryClient.invalidateQueries({ queryKey: ["company-call-status"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const pending = members.filter((m) => m.status === "pending");
  const decided = members.filter((m) => m.status !== "pending");
  const approved = members.filter((m) => m.status === "approved");

  return (
    <AppShell title="Admin" subtitle="Access requests, roles and caller setup">
      <Tabs defaultValue={tab ?? "requests"}>
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1">
          <TabsTrigger value="requests">Access requests ({pending.length})</TabsTrigger>
          <TabsTrigger value="members">Members</TabsTrigger>
          <TabsTrigger value="acknowledgements">Acknowledgements</TabsTrigger>
          <TabsTrigger value="callers">Callers</TabsTrigger>
          <TabsTrigger value="targets">Targets</TabsTrigger>
          <TabsTrigger value="emails">Email templates</TabsTrigger>
          <TabsTrigger value="whatsapp">WhatsApp template</TabsTrigger>
          <TabsTrigger value="roles">Roles</TabsTrigger>
          <TabsTrigger value="follow-up-settings">Follow-up settings</TabsTrigger>
          <TabsTrigger value="inbound">Inbound</TabsTrigger>
          <TabsTrigger value="contact-review">Monthly contact review</TabsTrigger>
          <TabsTrigger value="call-approvals">Call approvals</TabsTrigger>
        </TabsList>

        <TabsContent value="follow-up-settings" className="mt-4"><FollowUpSettings/></TabsContent>
        <TabsContent value="acknowledgements" className="mt-4"><GrowthSchemeAcknowledgements /></TabsContent>
        <TabsContent value="inbound" className="mt-4"><InboundSettings/></TabsContent>
        <TabsContent value="contact-review" className="mt-4"><MonthlyContactReview /></TabsContent>
        <TabsContent value="call-approvals" className="mt-4"><CallApprovalQueue /></TabsContent>
        <TabsContent value="requests" className="mt-4">
          <div className="surface-panel overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Requested</TableHead>
                  <TableHead className="text-right">Decision</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <TableRow>
                    <TableCell colSpan={4}>Loading…</TableCell>
                  </TableRow>
                ) : pending.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={4} className="text-muted-foreground">
                      No sign-ups waiting.
                    </TableCell>
                  </TableRow>
                ) : (
                  pending.map((member) => (
                    <TableRow key={member.id}>
                      <TableCell>{member.full_name ?? "—"}</TableCell>
                      <TableCell>{member.email}</TableCell>
                      <TableCell>{new Date(member.created_at).toLocaleDateString()}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          <Button
                            size="sm"
                            onClick={() =>
                              setStatus.mutate({ id: member.id, status: "approved" })
                            }
                          >
                            <Check className="size-4" /> Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setStatus.mutate({ id: member.id, status: "rejected" })
                            }
                          >
                            <X className="size-4" /> Decline
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="members" className="mt-4">
          {warmFlowAccess.error ? <p role="alert" className="mb-3 text-sm text-destructive">{warmFlowAccess.error.message}</p> : null}
          {memberProcesses.error?<p role="alert" className="mb-3 text-sm text-destructive">{memberProcesses.error.message}</p>:null}
          <div className="surface-panel overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Warm Flow</TableHead>
                    <TableHead>Interested leads</TableHead>
                  <TableHead>Inbound</TableHead>
                  <TableHead>Outbound</TableHead>
                  <TableHead className="text-right">Change</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {decided.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={9} className="text-muted-foreground">
                      No members yet.
                    </TableCell>
                  </TableRow>
                ) : (
                  decided.map((member) => (
                    <TableRow key={member.id}>
                      <TableCell>{member.full_name ?? "—"}</TableCell>
                      <TableCell>{member.email}</TableCell>
                      <TableCell>
                        {canChangeRole(myRole, roleOf(member.id), member.id === user?.id) ? (
                          <Select
                            value={roleOf(member.id)}
                            onValueChange={(value) =>
                              setRole.mutate({ id: member.id, role: value as AppRole })
                            }
                          >
                            <SelectTrigger className="h-8 w-52" aria-label={`Role for ${member.email}`}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {ASSIGNABLE_ROLES.map((r) => (
                                <SelectItem key={r} value={r}>
                                  {ROLE_LABEL[r]}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <Badge variant={roleOf(member.id) === "member" ? "secondary" : "outline"}>
                            {ROLE_LABEL[roleOf(member.id)]}
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell>{statusBadge(member.status)}</TableCell>
                      <TableCell>
                        {roleOf(member.id) === 'admin' ? <span className="text-xs text-muted-foreground">Always allowed</span> : (
                          <Switch
                            aria-label={`Warm Flow access for ${member.full_name || member.email}`}
                            checked={warmFlowAccess.data?.some(row => row.user_id === member.id) === true}
                            disabled={member.status !== 'approved' || warmFlowAccess.isPending || !!warmFlowAccess.error || setWarmFlowAccess.isPending}
                            onCheckedChange={allowed => setWarmFlowAccess.mutate({ id: member.id, allowed })}
                          />
                        )}
                      </TableCell>
                      <TableCell>
                        {roleOf(member.id) === 'admin' ? <span className="text-xs text-muted-foreground">Always allowed</span> : (
                          <Switch
                            aria-label={`Interested leads access for ${member.full_name || member.email}`}
                            checked={interestedAccess.data?.some(row => row.user_id === member.id) === true}
                            disabled={member.status !== 'approved' || interestedAccess.isPending || !!interestedAccess.error || setInterestedAccess.isPending}
                            onCheckedChange={allowed => setInterestedAccess.mutate({ id: member.id, allowed })}
                          />
                        )}
                      </TableCell>
                      {(['inbound','outbound'] as const).map(direction=><TableCell key={direction}><MemberProcessChecklist member={member.id} name={member.full_name??member.email} direction={direction} rows={memberProcesses.data??[]} disabled={member.status!=='approved'||myRole!=='admin'||memberProcesses.isPending||!!memberProcesses.error||setMemberProcess.isPending} onChange={(process,active)=>setMemberProcess.mutate({member:member.id,process,direction,active})}/></TableCell>)}
                      <TableCell className="text-right">
                        {member.id === user?.id ? (
                          <span className="text-xs text-muted-foreground">That's you</span>
                        ) : roleOf(member.id) === "admin" ? (
                          <span className="text-xs text-muted-foreground">Admins can't be changed</span>
                        ) : member.status === "approved" ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setStatus.mutate({ id: member.id, status: "rejected" })
                            }
                          >
                            Revoke access
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            onClick={() =>
                              setStatus.mutate({ id: member.id, status: "approved" })
                            }
                          >
                            Approve
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="callers" className="mt-4">
          <div className="surface-panel p-5">
            <h2 className="text-base font-semibold">Phone agent IDs</h2>
            <p className="mt-1 mb-4 text-sm text-muted-foreground">
              Choose each caller from the current phone-system users so click-to-call uses their
              own Agent ID, not their extension.
            </p>
            {saveAgentId.isError && <p role="alert" className="mb-3 text-sm text-destructive">{saveAgentId.error.message}</p>}
            {callingAgents.error ? (
              <div role="alert" className="mb-3 flex flex-wrap items-center gap-3 text-sm text-destructive">
                <span>{callingAgents.error.message}</span>
                <Button size="sm" variant="outline" onClick={() => void callingAgents.refetch()}>Retry</Button>
              </div>
            ) : null}
            <div className="space-y-3">
              {approved.map((member) => {
                const options = callingAgents.data ?? [];
                const selectedAgent = agentDrafts[member.id] ?? member.voiso_user_id ?? "";
                const currentMissing = Boolean(
                  member.voiso_user_id &&
                  callingAgents.isSuccess &&
                  !options.some((agent) => agent.id === member.voiso_user_id),
                );
                return (
                  <div key={member.id} className="flex flex-wrap items-center gap-2">
                    <div className="min-w-48 flex-1">
                      <p className="text-sm font-medium">{member.full_name ?? member.email}</p>
                      <p className="text-xs text-muted-foreground">{member.email}</p>
                      {currentMissing ? <p className="mt-1 text-xs text-destructive">Saved ID {member.voiso_user_id} is no longer available. Choose a replacement.</p> : null}
                    </div>
                    <Select
                      value={selectedAgent || "not-linked"}
                      disabled={callingAgents.isPending || Boolean(callingAgents.error)}
                      onValueChange={(value) =>
                        setAgentDrafts((prev) => ({ ...prev, [member.id]: value === "not-linked" ? "" : value }))
                      }
                    >
                      <SelectTrigger className="w-full sm:w-96" aria-label={`Phone agent for ${member.full_name ?? member.email}`}>
                        <SelectValue placeholder={callingAgents.isPending ? "Loading current agents…" : "Select current agent"} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="not-linked">Not linked</SelectItem>
                        {currentMissing && member.voiso_user_id ? (
                          <SelectItem value={member.voiso_user_id}>Unavailable saved ID {member.voiso_user_id}</SelectItem>
                        ) : null}
                        {options.map((agent) => (
                          <SelectItem key={agent.id} value={agent.id}>
                            {agent.name} — ID {agent.id}{agent.extension ? ` · ext ${agent.extension}` : ""}{agent.email ? ` · ${agent.email}` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={saveAgentId.isPending || callingAgents.isPending || (currentMissing && selectedAgent === member.voiso_user_id)}
                      onClick={() => saveAgentId.mutate({ id: member.id, agentId: selectedAgent })}
                    >
                      Save
                    </Button>
                  </div>
                );
              })}
              {approved.length === 0 ? (
                <p className="text-sm text-muted-foreground">No approved members yet.</p>
              ) : null}
            </div>
          </div>
        </TabsContent>

        <TabsContent value="roles" className="mt-4">
          <RolesGuide />
        </TabsContent>

        <TabsContent value="emails" className="mt-4">
          <EmailTemplatesPanel />
        </TabsContent>

        <TabsContent value="whatsapp" className="mt-4">
          <WhatsAppTemplatePanel />
        </TabsContent>

        <TabsContent value="targets" className="mt-4">
          <TargetsPanel members={approved} />
        </TabsContent>
      </Tabs>
    </AppShell>
  );
}

type TargetRow = { id: string; user_id: string | null; daily_interested: number };

function TargetsPanel({ members }: { members: ProfileRow[] }) {
  const queryClient = useQueryClient();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const db = supabase as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any

  const { data: rows = [] } = useQuery({
    queryKey: ["performance-targets"],
    queryFn: async () => {
      const { data, error } = await db.from("performance_targets").select("id, user_id, daily_interested");
      if (error) throw error;
      return data as TargetRow[];
    },
  });
  const def = rows.find((r) => r.user_id === null);
  const byUser = new Map(rows.filter((r) => r.user_id).map((r) => [r.user_id as string, r]));

  const save = useMutation({
    mutationFn: async ({ userId, value }: { userId: string | null; value: string }) => {
      const trimmed = value.trim();
      if (userId && trimmed === "") {
        const { error } = await db.from("performance_targets").delete().eq("user_id", userId);
        if (error) throw error;
        return;
      }
      const n = Number(trimmed);
      if (!Number.isInteger(n) || n < 0) throw new Error("Enter a whole number");
      const existing = userId ? byUser.get(userId) : def;
      const { error } = existing
        ? await db.from("performance_targets").update({ daily_interested: n, updated_at: new Date().toISOString() }).eq("id", existing.id)
        : await db.from("performance_targets").insert({ user_id: userId, daily_interested: n });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Target saved");
      void queryClient.invalidateQueries({ queryKey: ["performance-targets"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const draftFor = (k: string, fallback: string) => drafts[k] ?? fallback;

  return (
    <div className="surface-panel space-y-5 p-5">
      <div>
        <h2 className="text-base font-semibold">Daily interested-call target</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Applies to every member unless you set a personal target below.
        </p>
        <div className="mt-3 flex items-center gap-2">
          <Input
            type="number"
            min={0}
            className="w-28"
            value={draftFor("default", String(def?.daily_interested ?? 10))}
            onChange={(e) => setDrafts((p) => ({ ...p, default: e.target.value }))}
          />
          <span className="text-sm text-muted-foreground">interested calls per day</span>
          <Button size="sm" variant="outline" onClick={() => save.mutate({ userId: null, value: draftFor("default", String(def?.daily_interested ?? 10)) })}>
            Save
          </Button>
        </div>
      </div>
      <div>
        <h3 className="text-sm font-semibold">Personal targets</h3>
        <p className="mb-3 text-xs text-muted-foreground">Leave empty and save to use the team target.</p>
        <div className="space-y-2">
          {members.map((m) => {
            const own = byUser.get(m.id);
            const val = draftFor(m.id, own ? String(own.daily_interested) : "");
            return (
              <div key={m.id} className="flex flex-wrap items-center gap-2">
                <div className="min-w-48 flex-1">
                  <p className="text-sm font-medium">{m.full_name ?? m.email}</p>
                  <p className="text-xs text-muted-foreground">
                    {own ? `Personal target: ${own.daily_interested}` : `Team target: ${def?.daily_interested ?? 10}`}
                  </p>
                </div>
                <Input
                  type="number"
                  min={0}
                  className="w-28"
                  placeholder={String(def?.daily_interested ?? 10)}
                  value={val}
                  onChange={(e) => setDrafts((p) => ({ ...p, [m.id]: e.target.value }))}
                />
                <Button size="sm" variant="outline" onClick={() => save.mutate({ userId: m.id, value: val })}>
                  Save
                </Button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
