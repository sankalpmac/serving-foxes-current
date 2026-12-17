import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import {
  batchGetMessages,
  gatewayHeaders,
  GMAIL_GATEWAY,
  listMailboxes,
  messageHeader,
  messageText,
} from "@/lib/gmail.server";
import { matchReplies, stripQuoted, type InboxMessage } from "@/lib/lead-email";
import { bounceRecipient, screenEmailReply } from './email-reply-screening';

type Admin = SupabaseClient<Database>;
type SentRow = { id: string; lead_id: string; kind: string; gmail_thread_id: string | null };

async function newInboxMessages(apiKey: string, key: string, startHistoryId: string | null) {
  // Returns new messages since the stored history id, or null when it expired.
  if (!startHistoryId) return null;
  const messages: InboxMessage[] = [];
  let pageToken: string | undefined;
  let latest = startHistoryId;
  for (let page = 0; page < 20; page++) {
    const url = new URL(`${GMAIL_GATEWAY}/users/me/history`);
    url.searchParams.set("startHistoryId", startHistoryId);
    url.searchParams.set("historyTypes", "messageAdded");
    url.searchParams.set("maxResults", "500");
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    const res = await fetch(url, { headers: gatewayHeaders(apiKey, key) });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Gmail history failed [${res.status}]: ${await res.text()}`);
    const body = (await res.json()) as {
      history?: { messagesAdded?: { message: InboxMessage }[] }[];
      historyId?: string;
      nextPageToken?: string;
    };
    for (const h of body.history ?? []) for (const a of h.messagesAdded ?? []) messages.push(a.message);
    if (body.historyId) latest = body.historyId;
    pageToken = body.nextPageToken;
    if (!pageToken) break;
  }
  return { messages, latest };
}

async function recentInboxMessages(apiKey: string, key: string) {
  // Full re-sync fallback: recent inbox messages from the last 7 days.
  const url = new URL(`${GMAIL_GATEWAY}/users/me/messages`);
  url.searchParams.set("q", "newer_than:7d -in:sent");
  url.searchParams.set("maxResults", "500");
  const res = await fetch(url, { headers: gatewayHeaders(apiKey, key) });
  if (!res.ok) throw new Error(`Gmail list failed [${res.status}]: ${await res.text()}`);
  const body = (await res.json()) as { messages?: InboxMessage[] };
  return body.messages ?? [];
}

/** Checks every template inbox for replies to platform-sent lead emails. */
export async function syncLeadEmailReplies(admin: Admin, apiKey: string) {
  const { data: inboxes, error: inboxError } = await admin.from("email_inboxes").select("kind, sender_email");
  if(inboxError)throw inboxError;
  const senders = new Set((inboxes ?? []).map((t) => t.sender_email.trim().toLowerCase()).filter(Boolean));
  const bank=await admin.from('follow_up_settings').select('bank_inbox').eq('id',1).maybeSingle();
  if(bank.error)throw bank.error;
  if(bank.data?.bank_inbox)senders.add(bank.data.bank_inbox.trim().toLowerCase());
  const processInboxes=await admin.from('follow_up_process_settings').select('email_inbox');
  if(processInboxes.error)throw processInboxes.error;
  for(const row of processInboxes.data??[])if(row.email_inbox.trim())senders.add(row.email_inbox.trim().toLowerCase());
  if (senders.size === 0) return { inboxes: 0, replies: 0 };
  const mailboxes = (await listMailboxes(apiKey)).filter((m) => senders.has(m.email));
  let replies = 0;

  for (const box of mailboxes) {
    const { data: state, error: stateError } = await admin
      .from("gmail_inbox_state")
      .select("last_history_id")
      .eq("sender_email", box.email)
      .maybeSingle();
    if(stateError)throw stateError;
    try {
      let result = await newInboxMessages(apiKey, box.connectionKey, state?.last_history_id ?? null);
      let messages: InboxMessage[];
      let latest: string | null;
      if (result) {
        messages = result.messages;
        latest = result.latest;
      } else {
        messages = await recentInboxMessages(apiKey, box.connectionKey);
        latest = box.historyId;
      }
      const threadIds = [...new Set(messages.map((m) => m.threadId))];
      const threads = new Map<string, SentRow>();
      for (let i = 0; i < threadIds.length; i += 200) {
        const { data, error } = await admin
          .from("lead_emails")
          .select("id, lead_id, kind, gmail_thread_id")
          .eq("sender_email", box.email)
          .in("gmail_thread_id", threadIds.slice(i, i + 200))
          .order("sent_at", { ascending: false });
        if(error)throw error;
        for (const row of data ?? []) if (row.gmail_thread_id && !threads.has(row.gmail_thread_id)) threads.set(row.gmail_thread_id, row);
      }
      const matched = matchReplies(messages, threads);
      // DSNs often arrive in a different thread. Inspect new inbox messages, but
      // attach them only to an explicit failed recipient in this exact sender inbox.
      const candidateIds = [...new Set(messages.filter(m=>!m.labelIds?.includes('SENT')&&!m.labelIds?.includes('DRAFT')).map(m=>m.id))];
      const knownResult = await admin.from('lead_email_replies').select('gmail_message_id').in('gmail_message_id',candidateIds);
      if(knownResult.error)throw knownResult.error;
      const storedIds=new Set(knownResult.data.map(r=>r.gmail_message_id));
      const fullInbox=await batchGetMessages(apiKey,box.connectionKey,candidateIds.filter(id=>!storedIds.has(id)));
      const fullById=new Map(fullInbox.map(m=>[m.id,m]));
      const matchedIds=new Set(matched.map(m=>m.message.id));
      for(const msg of fullInbox){
        if(matchedIds.has(msg.id))continue;
        const input={from:messageHeader(msg,'From')??'',subject:messageHeader(msg,'Subject')??'',body:messageText(msg),contentType:messageHeader(msg,'Content-Type')??''};
        if(screenEmailReply(input)!=='bounce')continue;
        const recipient=bounceRecipient(input.body);if(!recipient)continue;
        const sent=await admin.from('lead_emails').select('id,lead_id,kind,gmail_thread_id').eq('sender_email',box.email).ilike('to_email',recipient).order('sent_at',{ascending:false}).limit(1).maybeSingle();
        if(sent.error)throw sent.error;
        if(sent.data){matched.push({message:msg,sent:sent.data});matchedIds.add(msg.id);}
      }
      if (matched.length) {
        const { data: known, error: knownError } = await admin
          .from("lead_email_replies")
          .select("gmail_message_id")
          .in("gmail_message_id", matched.map((m) => m.message.id));
        if(knownError)throw knownError;
        const knownIds = new Set((known ?? []).map((k) => k.gmail_message_id));
        const fresh = matched.filter((m) => !knownIds.has(m.message.id));
        for (const { message, sent } of fresh) {
          const msg = fullById.get(message.id);
          if (!msg) throw new Error('A new inbox message could not be read; reply check is incomplete.');
          const from = messageHeader(msg, "From") ?? "";
          if (from.toLowerCase().includes(box.email)) continue; // our own follow-up in the thread
          const receivedAt = msg.internalDate ? new Date(Number(msg.internalDate)).toISOString() : new Date().toISOString();
          const text = stripQuoted(messageText(msg)).slice(0, 20000);
          const classification=screenEmailReply({from,subject:messageHeader(msg,'Subject')??'',body:messageText(msg),contentType:messageHeader(msg,'Content-Type')??'',autoSubmitted:messageHeader(msg,'Auto-Submitted')??'no'});
          const { data: recorded, error } = await admin.rpc('record_screened_email_reply',{p_reply:{
            lead_email_id: sent.id,
            lead_id: sent.lead_id,
            kind: sent.kind,
            gmail_message_id: msg.id,
            gmail_thread_id: msg.threadId,
            from_email: from,
            subject: messageHeader(msg, "Subject"),
            snippet: msg.snippet ?? null,
            body: text || msg.snippet || null,
            received_at: receivedAt,
            classification,
          }});
          if(error)throw error;
          if(recorded)replies++;
        }
      }
      const savedState=await admin.from("gmail_inbox_state").upsert({
        sender_email: box.email,
        last_history_id: latest,
        last_checked_at: new Date().toISOString(),
        last_error: null,
        updated_at: new Date().toISOString(),
      });
      if(savedState.error)throw savedState.error;
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      console.error(`Reply check failed for a configured inbox: ${message}`);
      await admin.from("gmail_inbox_state").upsert({
        sender_email: box.email,
        last_history_id: state?.last_history_id ?? null,
        last_checked_at: new Date().toISOString(),
        last_error: message.slice(0, 500),
        updated_at: new Date().toISOString(),
      });
    }
  }
  return { inboxes: mailboxes.length, replies };
}
