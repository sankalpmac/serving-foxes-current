import type { supabase } from "@/integrations/supabase/client";

export type ProspectScenario = "interested" | "callback";
export type ProspectFilter = ProspectScenario | "all";
export function canViewAgentSchedule(viewer: string | undefined, member: string, isAdmin: boolean) {
  return Boolean(viewer) && (isAdmin || viewer === member);
}
export async function scheduleProspectsQuery(client: typeof supabase, member: string, scenario: ProspectFilter, page: number,direction:'inbound'|'outbound'='outbound') {
  const result = await client.rpc("agent_prospect_tracks", { p_member: member, p_scenario: scenario, p_page: page,p_direction:direction });
  const payload = result.data as unknown as { rows: import("@/integrations/supabase/types").Database["public"]["Tables"]["leads"]["Row"][]; count: number;counts:Record<string,number> } | null;
  return { data: payload?.rows ?? [], count: payload?.count ?? 0, counts:{...payload?.counts,[direction]:payload?.count??0},error: result.error };
}
export type ScheduleStep = { id: string; when: string; channels: string; offset: number; anchor: "call" | "appointment"; conditional?: boolean; sms?: string };
const minute = 60_000;
const day = 24 * 60 * minute;
export const PROSPECT_SCHEDULE: Record<ProspectScenario, ScheduleStep[]> = {
  interested: [
    { id: "invite", when: "Immediate · on call", channels: "Calendar invite", offset: 0, anchor: "call" },
    { id: "confirmation", when: "Within 15 minutes", channels: "Email", offset: 15 * minute, anchor: "call" },
    { id: "reminder", when: "24 hours before", channels: "SMS / Email", offset: -day, anchor: "appointment", sms: "Hi {name}, a reminder of our funding call for {company} on {appointment}. Speak soon! {agent}, Serving Foxes. Reply STOP to opt out." },
    { id: "call", when: "Scheduled time", channels: "Phone call", offset: 0, anchor: "appointment" },
    { id: "missed", when: "No answer · +5 minutes", channels: "Voicemail + SMS / Email", offset: 5 * minute, anchor: "appointment", conditional: true, sms: "Hi {name}, I tried calling about funding for {company}. Please reply with a good time to talk. {agent}, Serving Foxes. Reply STOP to opt out." },
  ],
  callback: [
    { id: "confirmation", when: "Within 10 minutes", channels: "SMS / Email", offset: 10 * minute, anchor: "call", sms: "Hi {name}, following our call, I'll call you on {appointment} about funding for {company}. {agent}, Serving Foxes. Reply STOP to opt out." },
    { id: "call", when: "Scheduled callback", channels: "Phone call", offset: 0, anchor: "appointment" },
    { id: "missed", when: "No answer · +2 hours", channels: "SMS / Email", offset: 120 * minute, anchor: "appointment", conditional: true, sms: "Hi {name}, sorry we missed each other. When would suit you to discuss funding for {company}? {agent}, Serving Foxes. Reply STOP to opt out." },
    { id: "day3", when: "Day 3", channels: "Phone call + Email", offset: 3 * day, anchor: "call" },
    { id: "day7", when: "Day 7", channels: "Phone call + SMS", offset: 7 * day, anchor: "call", sms: "Hi {name}, checking in on funding for {company}. Still interested? Reply with a convenient time to talk. {agent}, Serving Foxes. Reply STOP to opt out." },
    { id: "nurture", when: "Day 14+", channels: "Email nurture", offset: 14 * day, anchor: "call" },
  ],
};
export function scheduleAt(step: ScheduleStep, calledAt: string | null, appointment: string | null) {
  const anchor = step.anchor === "call" ? calledAt : appointment;
  if (!anchor) return null;
  const date = new Date(anchor).getTime();
  return Number.isFinite(date) ? new Date(date + step.offset).toISOString() : null;
}
export function renderSms(body: string, values: { name: string; company: string; agent: string; appointment: string }) {
  return body.replace(/\{(name|company|agent|appointment)\}/g, (_, key: keyof typeof values) => values[key]);
}