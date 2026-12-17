import { describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { PROSPECT_SCHEDULE, renderSms, scheduleAt, scheduleProspectsQuery, canViewAgentSchedule } from "./prospect-schedule";
describe("Agent-private prospect schedule", () => {
  it('uses the Interested dropdown total, never the all-contact total, for the selected direction',async()=>{
    const client=createClient<Database>('https://example.test','test-key',{auth:{persistSession:false},global:{fetch:async()=>new Response(JSON.stringify({rows:[{id:'interested-contact'}],count:4,counts:{outbound:666,inbound:3}}),{headers:{'Content-Type':'application/json'}})}});
    const result=await scheduleProspectsQuery(client,'agent-a','interested',0,'outbound');
    expect(result.count).toBe(4);expect(result.counts['outbound']).toBe(4);expect(result.counts['inbound']).toBe(3);
  });
  it("allows the assigned agent and Admin, but no other member", () => {
    expect(canViewAgentSchedule("agent-a", "agent-a", false)).toBe(true);
    expect(canViewAgentSchedule("agent-b", "agent-a", false)).toBe(false);
    expect(canViewAgentSchedule("admin", "agent-a", true)).toBe(true);
    expect(canViewAgentSchedule(undefined, "agent-a", true)).toBe(false);
  });
  it.each(["all", "interested", "callback"] as const)("requests only the selected agent's %s schedule", async scenario => {
    let requestBody = "";
    let requestedUrl = "";
    const client = createClient<Database>("https://example.test", "test-key", { auth: { persistSession: false }, global: { fetch: async (input, init) => {
      requestedUrl = String(input); requestBody = String(init?.body);
      return new Response(JSON.stringify({rows: [],count: 0}), {headers: {"Content-Type":"application/json"}});
    } } });
    await scheduleProspectsQuery(client,"agent-a",scenario,2);
    expect(new URL(requestedUrl).pathname).toBe("/rest/v1/rpc/agent_prospect_tracks");
    expect(JSON.parse(requestBody)).toEqual({p_member:"agent-a",p_scenario:scenario,p_page:2,p_direction:'outbound'});
  });
  it("retains the genuine 666-contact total and later dropdown pages", async () => {
    let body = "";
    const client = createClient<Database>("https://example.test", "test-key", { auth: { persistSession: false }, global: { fetch: async (_input, init) => {
      body = String(init?.body);
      return new Response(JSON.stringify({rows:[{id:"contact-666",full_name:"Last contact"}],count:666,counts:{outbound:666,inbound:0}}), {headers:{"Content-Type":"application/json"}});
    } } });
    const result = await scheduleProspectsQuery(client,"agent-a","all",13);
    expect(JSON.parse(body)).toEqual({p_member:"agent-a",p_scenario:"all",p_page:13,p_direction:"outbound"});
    expect(result.count).toBe(666);
    expect(result.counts['outbound']).toBe(666);
    expect(result.data.map(l=>l.id)).toEqual(["contact-666"]);
  });
});
describe("Uploaded channel schedule", () => {
  const call = "2026-11-18T10:00:00.000Z";
  const appointment = "2026-11-20T12:00:00.000Z";
  it.each([
    ["interested", "invite", call],
    ["interested", "confirmation", "2026-11-18T10:15:00.000Z"],
    ["interested", "reminder", "2026-11-19T12:00:00.000Z"],
    ["interested", "call", appointment],
    ["interested", "missed", "2026-11-20T12:05:00.000Z"],
    ["callback", "confirmation", "2026-11-18T10:10:00.000Z"],
    ["callback", "call", appointment],
    ["callback", "missed", "2026-11-20T14:00:00.000Z"],
    ["callback", "day3", "2026-11-21T10:00:00.000Z"],
    ["callback", "day7", "2026-11-25T10:00:00.000Z"],
    ["callback", "nurture", "2026-12-02T10:00:00.000Z"],
  ] as const)("%s %s follows the supplied timing", (scenario, id, expected) => {
    const step = PROSPECT_SCHEDULE[scenario].find(s => s.id === id);
    expect(step).toBeDefined();
    if (!step) throw new Error("Missing step");
    expect(scheduleAt(step, call, appointment)).toBe(expected);
  });
  it("does not invent an appointment", () => {
    const step = PROSPECT_SCHEDULE.interested.find(s => s.id === "reminder");
    if (!step) throw new Error("Missing reminder");
    expect(scheduleAt(step, call, null)).toBeNull();
  });
  it("no-answer steps are conditional", () => {
    expect(PROSPECT_SCHEDULE.interested.find(s => s.id === "missed")?.conditional).toBe(true);
    expect(PROSPECT_SCHEDULE.callback.find(s => s.id === "missed")?.conditional).toBe(true);
  });
  it("personalises names and company without changing numbers", () => expect(renderSms("Hi {name}, {company}, {agent}, {appointment}", { name: "Sam", company: "Fox Ltd", agent: "Diksha", appointment: "20 Nov, 12:00" })).toBe("Hi Sam, Fox Ltd, Diksha, 20 Nov, 12:00"));
});