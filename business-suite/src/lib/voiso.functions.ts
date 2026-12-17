import { createServerFn } from "@tanstack/react-start";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertContactOpen } from "@/lib/contact-preferences.server";

export class VoisoRejected extends Error {}

function voisoBase() {
  const domain = process.env["VOISO_DOMAIN"];
  const apiKey = process.env["VOISO_API_KEY"];
  if (!domain || !apiKey) return null;
  const base = domain.startsWith("http") ? domain : `https://${domain}`;
  return { base: base.replace(/\/+$/, ""), apiKey };
}

export async function voisoFetch(path: string, init?: RequestInit) {
  const config = voisoBase();
  if (!config) throw new Error("The phone system is not configured yet.");
  const res = await fetch(`${config.base}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(init?.headers ?? {}),
    },
  });
  const text = await res.text();
  if (!res.ok) {
    const Failure=res.status<500?VoisoRejected:Error;
    console.error(`Voiso request ${path} failed [${res.status}]: ${text}`);
    if (res.status === 401 || res.status === 403) {
      throw new Failure(
        "The phone system rejected the credentials or this action is not permitted.",
      );
    }
    if (res.status === 404 && path.startsWith("/api/v4/users/")) {
      throw new Failure(
        "Your saved phone agent no longer exists in Voiso. Ask Admin to select your current Voiso agent in Admin → Callers; no call has been started.",
      );
    }
    // Surface Voiso's validation details, e.g. {"errors":{"user":["is offline"]}}
    let detail = "";
    try {
      const parsed = JSON.parse(text) as { errors?: Record<string, string[] | string> };
      if (parsed?.errors) {
        detail = Object.entries(parsed.errors)
          .map(([field, msgs]) => `${field} ${Array.isArray(msgs) ? msgs.join(", ") : msgs}`)
          .join("; ");
      }
    } catch {
      /* ignore non-JSON bodies */
    }
    if (/user is offline/i.test(detail)) {
      throw new Failure(
        "Your phone agent is offline in Voiso. Sign in to the Voiso agent panel and set yourself available, then try the call again.",
      );
    }
    throw new Failure(
      detail
        ? `The phone system could not start the call: ${detail}.`
        : `The phone system returned an error (${res.status}).`,
    );
  }
  try {
    return text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export type CallingAgentOption = {
  id: string;
  name: string;
  email: string;
  extension: string | null;
  status: string | null;
};

/** Lists only current phone-system users so Admin cannot guess a removed user ID. */
export const listCallingAgents = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const permission = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (permission.error || !permission.data) throw new Error("Only Admin can view phone agent IDs.");
    const result = await voisoFetch("/api/v4/users");
    const users = result["users"];
    if (!Array.isArray(users)) throw new Error("Could not load the current phone-system users.");
    return users.flatMap((entry): CallingAgentOption[] => {
      if (typeof entry !== "object" || entry === null) return [];
      const user = entry as Record<string, unknown>;
      if (user["id"] == null) return [];
      return [{
        id: String(user["id"]),
        name: user["name"] ? String(user["name"]) : "Unnamed agent",
        email: user["email"] ? String(user["email"]) : "",
        extension: user["extension"] == null ? null : String(user["extension"]),
        status: user["status"] == null ? null : String(user["status"]),
      }];
    });
  });

/** Validates and saves a caller's current phone-system user ID. */
export const saveCallingAgent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { memberId: string; agentId: string }) => {
    if (!input.memberId) throw new Error("Member is required.");
    const agentId = input.agentId.trim();
    if (agentId && !/^\d+$/.test(agentId)) throw new Error("Enter the numeric Voiso user ID, not an extension or email.");
    return { memberId: input.memberId, agentId };
  })
  .handler(async ({ data, context }) => {
    const permission = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (permission.error || !permission.data) throw new Error("Only Admin can change phone agent IDs.");
    if (data.agentId) {
      try {
        await voisoFetch(`/api/v4/users/${encodeURIComponent(data.agentId)}`);
      } catch (error) {
        if (error instanceof VoisoRejected && error.message.includes("saved phone agent no longer exists")) {
          throw new Error("That Agent ID is not a current Voiso user. Choose an agent from the current list; nothing was saved.");
        }
        throw error;
      }
    }
    const result = await context.supabase.from("profiles").update({ voiso_user_id: data.agentId || null }).eq("id", data.memberId);
    if (result.error) throw new Error("Could not save the phone agent ID.");
    return { ok: true as const };
  });

/** Whether the phone system credentials are present. */
export const getCallingStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: profile } = await context.supabase
      .from("profiles")
      .select("voiso_user_id")
      .eq("id", context.userId)
      .maybeSingle();
    return {
      configured: voisoBase() !== null,
      agentLinked: Boolean(profile?.voiso_user_id),
    };
  });

/** Starts an outbound call to a lead from the signed-in caller's phone agent. */
export const startCall = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { leadId: string }) => {
    if (!input.leadId) throw new Error("leadId is required");
    return input;
  })
  .handler(async ({ data, context }) => {
    const { data: profile } = await context.supabase
      .from("profiles")
      .select("voiso_user_id")
      .eq("id", context.userId)
      .maybeSingle();
    if (!profile?.voiso_user_id) {
      throw new Error("Your phone agent ID has not been set by the admin yet.");
    }

    const { data: lead } = await context.supabase
      .from("leads")
      .select("id, phone, full_name")
      .eq("id", data.leadId)
      .maybeSingle();
    if (!lead) throw new Error("Lead not found.");
    if (!lead.phone) throw new Error("This lead has no phone number.");

    await assertContactOpen(context.supabase, lead.id);
    const callPermission=await context.supabase.rpc('lead_call_allowed',{p_lead:lead.id});
    if(callPermission.error)throw new Error('Could not check calling approval. No call started.');
    if(!callPermission.data){
      const {data:l}=await context.supabase.from('leads').select('assigned_to,last_call_outcome,contact_stopped_at').eq('id',lead.id).maybeSingle();
      const outcome=String(l?.last_call_outcome??'').toLowerCase().replace(/\s+/g,'_');
      if(l?.contact_stopped_at)throw new Error('This prospect asked not to be contacted, so calling is stopped.');
      if(['not_interested','wrong_number','declined','no','won'].includes(outcome))throw new Error(`This prospect's last outcome is "${l?.last_call_outcome}", so calling is closed. Ask an Admin to reopen it if they should be called again.`);
      if(l&&l.assigned_to!==context.userId)throw new Error('This prospect is not assigned to you, so you cannot call it. Ask an Admin to assign it to you.');
      throw new Error('This prospect has reached its call limit. Ask an Admin to approve more calls.');
    }
    // Validate the configured agent before consuming a call reservation. Never
    // fall back to another member's agent when an account has been removed.
    await voisoFetch(`/api/v4/users/${encodeURIComponent(String(profile.voiso_user_id))}`);
    // Permission is checked as the caller before the privileged atomic reservation.
    const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
    const reservation=await supabaseAdmin.rpc('reserve_prospect_call',{p_lead:lead.id,p_actor:context.userId});
    if(reservation.error||!reservation.data)throw new Error(reservation.error?.message??'No call started.');
    let result:Record<string,unknown>;
    try {
      result = await voisoFetch("/api/v4/voice/calls", {
        method: "POST",
        body: JSON.stringify({
          user_id: profile.voiso_user_id,
          phone_number: lead.phone.replace(/[^\d]/g, ""),
          source: { system: "Serving Foxes Ops", account_id: lead.id },
        }),
      });
    } catch(error) {
      // A definite rejection releases the slot; ambiguous outcomes retain it.
      const released=await supabaseAdmin.rpc('finish_prospect_call',{p_lead:lead.id,p_reservation:reservation.data,p_started:!(error instanceof VoisoRejected)});
      if(released.error)throw new Error('Call status could not be saved. Check Voiso before trying again.');
      throw error;
    }

    const callId =
      (result["call_id"] as string | undefined) ?? (result["id"] as string | undefined) ?? null;

    const finished=await supabaseAdmin.rpc('finish_prospect_call',{p_lead:lead.id,p_reservation:reservation.data,p_started:true});
    if(finished.error)throw new Error('Call started but its status could not be saved. Check Voiso before trying again.');

    return { ok: true as const, callId };
  });

/** Reads the signed-in caller's phone-agent availability from the Voiso user record. */
export const getAgentStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const config = voisoBase();
    const { data: profile } = await context.supabase
      .from("profiles")
      .select("voiso_user_id")
      .eq("id", context.userId)
      .maybeSingle();
    if (!profile?.voiso_user_id) return { status: null, agentLinked: false as const };
    if (!config) return { agentLinked: true as const, status: null, panelUrl: null };

    const result = await voisoFetch(
      `/api/v4/users/${encodeURIComponent(String(profile.voiso_user_id))}`,
    );
    // The user object arrives nested under a "user" key.
    const user = (result["user"] ?? result) as Record<string, unknown>;
    return {
      agentLinked: true as const,
      status: user["status"] ? String(user["status"]).toLowerCase() : null,
      panelUrl: config.base,
    };
  });
