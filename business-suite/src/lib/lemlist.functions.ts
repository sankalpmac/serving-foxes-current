import { createServerFn } from "@tanstack/react-start";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { plainToHtml } from "@/lib/lemlist";
import { lemlistFetch, syncLemlistReplies } from "@/lib/lemlist.server";
import { assertContactOpen } from './contact-preferences.server';

const UUID = /^[0-9a-f-]{36}$/i;

/** Answers a lemlist reply from the CMS: goes out through lemlist, in the same thread, from the campaign's mailbox. */
export const sendLemlistReply = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { replyId: string; message: string }) => {
    if (typeof input?.replyId !== "string" || !UUID.test(input.replyId)) throw new Error("Invalid reply.");
    const message = typeof input?.message === "string" ? input.message.trim() : "";
    if (!message) throw new Error("Write a message first.");
    if (message.length > 10000) throw new Error("That message is too long.");
    return { replyId: input.replyId, message };
  })
  .handler(async ({ data, context }) => {
    const { data: reply } = await context.supabase
      .from("lemlist_replies")
      .select("id, lead_id, activity_id, contact_id, from_email, subject, send_user_id, send_user_email, send_user_mailbox_id")
      .eq("id", data.replyId)
      .maybeSingle();
    if (!reply) throw new Error("Reply not found.");
    const { data: allowed, error: permError } = await context.supabase.rpc("can_email_lead", { _lead_id: reply.lead_id });
    if (permError) throw new Error("Could not check your access to this lead.");
    if (!allowed) throw new Error("You can only reply to leads assigned to you.");
    if (!reply.send_user_id || !reply.send_user_email || !reply.send_user_mailbox_id || !reply.contact_id) {
      throw new Error("lemlist didn't say which mailbox this campaign uses, so it can't be answered from here.");
    }

    await assertContactOpen(context.supabase,reply.lead_id);
    const result = (await lemlistFetch("/inbox/email", {
      method: "POST",
      body: {
        sendUserId: reply.send_user_id,
        sendUserEmail: reply.send_user_email,
        sendUserMailboxId: reply.send_user_mailbox_id,
        contactId: reply.contact_id,
        replyToActivityId: reply.activity_id,
        message: plainToHtml(data.message),
      },
    })) as { ok?: boolean };
    if (result && result.ok === false) throw new Error("lemlist did not send the email.");

    const { data: me } = await context.supabase.from("profiles").select("full_name, email").eq("id", context.userId).maybeSingle();
    const name = me?.full_name ?? me?.email ?? null;
    const now = new Date().toISOString();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("lemlist_sent").insert({
      lead_id: reply.lead_id,
      reply_id: reply.id,
      from_email: reply.send_user_email,
      to_email: reply.from_email,
      subject: reply.subject,
      body: data.message,
      sent_by: context.userId,
      sent_by_name: name,
      sent_at: now,
    });
    if (error) console.error("Sent through lemlist, but could not record it:", error.message);
    await supabaseAdmin.from("lead_events").insert({
      lead_id: reply.lead_id,
      type: "lemlist_reply_sent",
      detail: `lemlist · replied from ${reply.send_user_email}`,
      actor_id: context.userId,
      actor_name: name,
    });
    return { ok: true as const, from: reply.send_user_email, to: reply.from_email };
  });

/** Admin only: checks lemlist for new replies right now (up to a few rounds). */
export const checkLemlistNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!isAdmin) throw new Error("Only admins can do this.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let replies = 0;
    let remaining = 0;
    for (let round = 0; round < 3; round++) {
      const r = await syncLemlistReplies(supabaseAdmin);
      replies += r.replies;
      remaining = r.remaining;
      if (remaining === 0) break;
    }
    return { replies, remaining };
  });
