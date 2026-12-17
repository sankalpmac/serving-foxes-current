import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { LEMLIST_TAG, leadFromActivity, pickNewReplies, replierEmail, replyText, type LemlistActivity } from "@/lib/lemlist";
import { classifyInboundReply } from "@/lib/inbound-classification.server";
import { createInboundItem, mappingFor } from "@/lib/inbound.server";

type Admin = SupabaseClient<Database>;

export const LEMLIST_GATEWAY = "https://connector-gateway.lovable.dev/udc_lemlist";
const MAX_PER_RUN = 20;
const MAX_PAGES = 10;

export function lemlistKeys() {
  const apiKey = process.env["LOVABLE_API_KEY"];
  const connectionKey = process.env["UDC_LEMLIST_API_KEY"];
  if (!apiKey || !connectionKey) throw new Error("lemlist isn't connected to this project.");
  return { apiKey, connectionKey };
}

export async function lemlistFetch(path: string, init: { method?: string; query?: Record<string, string>; body?: unknown } = {}) {
  const { apiKey, connectionKey } = lemlistKeys();
  const url = new URL(`${LEMLIST_GATEWAY}${path}`);
  for (const [k, v] of Object.entries(init.query ?? {})) url.searchParams.set(k, v);
  const res = await fetch(url, {
    method: init.method ?? "GET",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "X-Connection-Api-Key": connectionKey,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : null,
  });
  if (!res.ok) {
    const text = await res.text();
    console.error(`lemlist request failed [${res.status}] ${path}: ${text}`);
    throw new Error(`lemlist request failed [${res.status}]: ${text.slice(0, 300)}`);
  }
  return res.json() as Promise<unknown>;
}

async function fetchReplyActivities(since: string | null) {
  const all: LemlistActivity[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const query: Record<string, string> = { version: "v2", type: "emailsReplied", limit: "100", offset: String(page * 100) };
    if (since) query["minDate"] = since;
    const rows = (await lemlistFetch("/activities", { query })) as LemlistActivity[];
    if (!Array.isArray(rows) || rows.length === 0) break;
    all.push(...rows);
    if (rows.length < 100) break;
  }
  return all;
}

async function fullReplyText(a: LemlistActivity) {
  if (!a.contactId) return "";
  try {
    const res = (await lemlistFetch(`/inbox/${encodeURIComponent(a.contactId)}`, { query: { limit: "30" } })) as {
      data?: { _id: string; message?: string | null }[];
    };
    const msg = (res.data ?? []).find((m) => m._id === a._id);
    return replyText(msg?.message).slice(0, 20000);
  } catch {
    return "";
  }
}

async function lemlistTagId(admin: Admin) {
  const { data: existing } = await admin
    .from("csv_sources")
    .select("id")
    .eq("label", LEMLIST_TAG)
    .is("deleting_at", null)
    .order("created_at")
    .limit(1);
  if (existing?.[0]) return existing[0].id;
  const { data, error } = await admin
    .from("csv_sources")
    .insert({ label: LEMLIST_TAG, file_name: "lemlist replies", created_by: null })
    .select("id")
    .single();
  if (error) throw new Error(`Could not create the lemlist tag: ${error.message}`);
  return data.id;
}

async function originalEmail(a: LemlistActivity) {
  if (!a.leadId) return null;
  try {
    const rows = (await lemlistFetch("/activities", { query: { version: "v2", type: "emailsSent", leadId: a.leadId, limit: "10" } })) as { campaignId?: string; name?: string; sequenceStep?: number; subject?: string; message?: string; createdAt?: string }[];
    const sent = (Array.isArray(rows) ? rows : []).filter((r) => !a.campaignId || r.campaignId === a.campaignId).sort((x, y) => String(y.createdAt).localeCompare(String(x.createdAt)))[0];
    return sent ? { campaign: sent.name ?? a.name ?? null, step: sent.sequenceStep ?? null, subject: sent.subject ?? null, body: replyText(sent.message).slice(0, 20000) || null, sent_at: sent.createdAt ?? null } : null;
  } catch { return null; }
}

async function saveReply(admin: Admin, a: LemlistActivity, tagId: string) {
  const email = replierEmail(a);
  const campaign = a.name ?? "lemlist campaign";
  const receivedAt = a.createdAt || new Date().toISOString();
  const body = (await fullReplyText(a)) || a.messagePreview || "";
  const verdict = await classifyInboundReply(body);
  const classified = { classification: verdict.classification, confidence: verdict.confidence, method: verdict.method, classified_at: new Date().toISOString() };
  const { data: matched } = await admin.rpc("lemlist_match_lead", { _email: email });
  let leadId = (matched as string | null) ?? null;
  if (verdict.classification === "negative" || verdict.classification === "ignore") {
    // Left entirely to lemlist: stored with its classification only; no CMS effect of any kind.
    if (!leadId) {
      const { error } = await admin.from("lemlist_reply_screenings").upsert({ activity_id: a._id, campaign_id: a.campaignId ?? null, from_email: email, body, received_at: receivedAt, ...classified }, { onConflict: "activity_id", ignoreDuplicates: true });
      if (error) throw new Error(`Could not store a reply: ${error.message}`);
      return true;
    }
    const { error } = await admin.from("lemlist_replies").insert({ lead_id: leadId, activity_id: a._id, contact_id: a.contactId ?? null, lemlist_lead_id: a.leadId ?? null, campaign_id: a.campaignId ?? null, campaign_name: a.name ?? null, from_email: a.fromEmail ?? email, to_email: a.sendUserEmail ?? null, subject: a.subject ?? null, snippet: a.messagePreview ?? null, body, created_new_lead: false, received_at: receivedAt, ...classified });
    if (error && error.code !== "23505") throw new Error(`Could not store a reply: ${error.message}`);
    return !error;
  }
  const mapping = await mappingFor(admin, "lemlist_reply", a.campaignId ?? null);
  let created = false;
  if (!leadId) {
    const fields = leadFromActivity(a);
    const { data: lead, error } = await admin
      .from("leads")
      .insert({ ...fields, source: LEMLIST_TAG, lead_source: "lemlist_reply", follow_up_direction: "inbound", process: mapping?.process ?? null, notes: `Replied to lemlist campaign "${campaign}"` })
      .select("id")
      .single();
    if (error) throw new Error(`Could not add the lead for ${email}: ${error.message}`);
    leadId = lead.id;
    created = true;
    await admin.from("lead_events").insert({ lead_id: leadId, type: "created", detail: `From lemlist · ${campaign}`, actor_name: "lemlist" });
  }

  const { data: saved, error } = await admin.from("lemlist_replies").insert({
    lead_id: leadId,
    activity_id: a._id,
    contact_id: a.contactId ?? null,
    lemlist_lead_id: a.leadId ?? null,
    campaign_id: a.campaignId ?? null,
    campaign_name: a.name ?? null,
    from_email: a.fromEmail ?? email,
    to_email: a.sendUserEmail ?? null,
    subject: a.subject ?? null,
    snippet: a.messagePreview ?? null,
    body: body || null,
    original_email: await originalEmail(a),
    ...classified,
    send_user_id: a.sendUserId ?? null,
    send_user_email: a.sendUserEmail ?? null,
    send_user_mailbox_id: a.sendUserMailboxId ?? null,
    created_new_lead: created,
    received_at: receivedAt,
  }).select("id").single();
  if (error) {
    if (error.code === "23505") return false; // already saved by an overlapping check
    throw new Error(`Could not save the reply from ${email}: ${error.message}`);
  }
  await admin.from("csv_source_leads").upsert({ source_id: tagId, lead_id: leadId }, { onConflict: "source_id,lead_id", ignoreDuplicates: true });
  await admin.from("leads").update({ unread_reply_at: receivedAt, follow_up_direction: "inbound", lead_source: "lemlist_reply" }).eq("id", leadId);
  await admin.from("lead_events").insert({
    lead_id: leadId,
    type: "lemlist_reply",
    detail: `lemlist · ${campaign} · ${verdict.classification === "positive" ? "Positive" : "Amber"}`,
    actor_name: a.fromEmail ?? email,
  });
  await createInboundItem(admin, { leadId, source: "lemlist_reply", externalId: a._id, label: verdict.classification === "positive" ? "Positive" : "Amber", process: mapping?.process ?? null, replyId: saved.id, receivedAt, answers: { reply: body, __campaign_id: a.campaignId ?? "" }, mappingId: mapping?.id ?? null });
  return true;
}

/** Pulls new lemlist campaign replies onto their CMS leads (creating leads for unknown people). */
export async function syncLemlistReplies(admin: Admin) {
  const { data: state } = await admin.from("lemlist_sync_state").select("*").eq("id", "main").maybeSingle();
  const now = new Date().toISOString();
  try {
    const activities = await fetchReplyActivities(state?.last_activity_at ?? null);
    const ids = activities.map((a) => a._id);
    const known = new Set<string>();
    for (let i = 0; i < ids.length; i += 200) {
      const { data } = await admin.from("lemlist_replies").select("activity_id").in("activity_id", ids.slice(i, i + 200));
      for (const r of data ?? []) known.add(r.activity_id);
    }
    const { batch, remaining } = pickNewReplies(activities, known, MAX_PER_RUN);
    let saved = 0;
    let cursor = state?.last_activity_at ?? null;
    if (batch.length) {
      const tagId = await lemlistTagId(admin);
      for (const a of batch) {
        if (await saveReply(admin, a, tagId)) saved++;
        cursor = a.createdAt;
      }
    }
    if (remaining === 0) {
      const newest = activities.reduce<string | null>((max, a) => (!max || a.createdAt > max ? a.createdAt : max), cursor);
      cursor = newest;
    }
    await admin.from("lemlist_sync_state").upsert({
      id: "main",
      last_activity_at: cursor,
      last_checked_at: now,
      last_error: null,
      replies_imported: (state?.replies_imported ?? 0) + saved,
      updated_at: now,
    });
    return { replies: saved, remaining };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error("lemlist reply check failed:", message);
    await admin.from("lemlist_sync_state").upsert({
      id: "main",
      last_activity_at: state?.last_activity_at ?? null,
      last_checked_at: now,
      last_error: message.slice(0, 500),
      replies_imported: state?.replies_imported ?? 0,
      updated_at: now,
    });
    throw e;
  }
}
