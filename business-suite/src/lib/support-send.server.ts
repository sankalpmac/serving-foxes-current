import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { z } from 'zod';
import { assertSupportContactOpen, parseSupportRequest, SupportHttpError, supportResponse, supportRoleAllowed } from './support-send';
import { buildRawEmail, resolveSenderMailbox, sendRawEmail } from './gmail.server';
import { parseCustomEmail } from './lead-email';
import { whatsappPhone, templateParameters, withinWhatsAppWindow, type WhatsAppTemplate } from './whatsapp';
import { directNumberHealth, loadWhatsAppNumber } from './whatsapp-account.server';
import { accountRoute } from './whatsapp-account';
import { whatsappRequest, whatsappTemplates, type WhatsAppSender } from './whatsapp.server';

type DB = SupabaseClient<Database>;
const contextSchema = z.object({
  contact: z.object({ id: z.string().uuid(), name: z.string().nullable(), phone: z.string().nullable(), email: z.string().nullable(), whatsapp_number_id: z.string().uuid().nullable(), email_assigned_to: z.string().uuid().nullable() }),
  contact_open: z.boolean(), last_inbound_at: z.string().nullable(), lead_id: z.string().uuid().nullable(),
  lead_email: z.string().nullable(), email_kind: z.enum(['funding', 'energy']),
});

async function readBody(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) throw new SupportHttpError(400, 'A JSON request body is required.');
  const chunks: Uint8Array[] = []; let size = 0;
  for (;;) {
    const next = await reader.read(); if (next.done) break;
    size += next.value.length;
    if (size > 256_000) { await reader.cancel(); throw new SupportHttpError(413, 'Request is too large.'); }
    chunks.push(next.value);
  }
  const bytes = new Uint8Array(size); let at = 0;
  for (const chunk of chunks) { bytes.set(chunk, at); at += chunk.length; }
  try { return JSON.parse(new TextDecoder().decode(bytes)) as unknown; }
  catch { throw new SupportHttpError(400, 'Invalid JSON request.'); }
}

export async function authenticateSupport(request: Request) {
  const match = /^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization') ?? '');
  const token = match?.[1];
  if (!token) throw new SupportHttpError(401, 'A valid bearer login token is required.');
  const url = process.env['SUPABASE_URL']; const key = process.env['SUPABASE_PUBLISHABLE_KEY'];
  if (!url || !key) throw new SupportHttpError(503, 'Support authentication is not configured.');
  const db = createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` }, fetch: (input, init) => {
      const headers = new Headers(init?.headers); headers.set('apikey', key);
      if (key.startsWith('sb_') && headers.get('Authorization') === `Bearer ${key}`) headers.delete('Authorization');
      return fetch(input, { ...init, headers });
    } },
  });
  const verified = await db.auth.getUser(token);
  if (verified.error || !verified.data.user) throw new SupportHttpError(401, 'Your login token is invalid or expired.');
  const userId = verified.data.user.id;
  const roles = await Promise.all(['admin', 'super_admin'].map(async role => {
    const result = await db.rpc('has_role', { _user_id: userId, _role: role as 'admin' | 'super_admin' });
    if (result.error) throw new SupportHttpError(503, 'Could not verify support access.');
    return result.data ? role : '';
  }));
  if (!supportRoleAllowed(roles)) throw new SupportHttpError(403, 'Customer Support is available only to Admin and Super Admin.');
  return { db, userId };
}

/** Support uses an explicitly saved number, never lead routing or a default-number fallback. */
async function checkedNumber(numberId: string): Promise<{ number: Awaited<ReturnType<typeof loadWhatsAppNumber>>; sender: WhatsAppSender }> {
  const number = await loadWhatsAppNumber(numberId);
  if (!number.active || number.account_paused) throw new SupportHttpError(409, 'The contact’s WhatsApp number is inactive or paused.');
  if (accountRoute(number).mode === 'direct') {
    const health = await directNumberHealth(number);
    if (!health.connected || !health.subscribed || !health.nameMatches || health.phoneId !== number.phone_number_id) {
      throw new SupportHttpError(409, 'The contact’s WhatsApp number failed its account, subscription or branding checks.');
    }
  } else {
    const actual = await whatsappRequest('/phone_number?fields=id,display_phone_number') as unknown as { id?: string; display_phone_number?: string };
    // Legacy gateway rows save their display number, not the provider's id.
    // Verify that exact saved number instead of rejecting or choosing another account.
    const matches = number.phone_number_id
      ? actual.id === number.phone_number_id
      : Boolean(actual.id && actual.display_phone_number && number.display_number && whatsappPhone(actual.display_phone_number) === whatsappPhone(number.display_number));
    if (!matches) throw new SupportHttpError(409, 'The saved WhatsApp number does not match its connected account. Nothing sent.');
  }
  return { number, sender: { numberId, inbound: number.purpose === 'inbound', __checked: true } };
}

export async function handleSupportSend(request: Request): Promise<Response> {
  let reservation: string | undefined; let privileged: DB | undefined;
  let providerStarted = false; let messageId: string | undefined;
  try {
    const { db, userId } = await authenticateSupport(request);
    const input = parseSupportRequest(await readBody(request));
    const read = await db.rpc('support_send_context', { p_contact: input.contact_id });
    if (read.error) throw new SupportHttpError(read.error.message.includes('not found') ? 404 : 403, read.error.message);
    const context = contextSchema.parse(read.data);
    const { contact } = context;

    if (input.action === 'templates') {
      if (!contact.whatsapp_number_id) throw new SupportHttpError(409, 'Choose a WhatsApp number for this contact first.');
      const { number } = await checkedNumber(contact.whatsapp_number_id);
      const templates = (await whatsappTemplates(number)).filter(t => t.status === 'APPROVED').map(t => ({ ...t, template_id: `${t.name}:${t.language}` }));
      return supportResponse({ ok: true, templates });
    }
    assertSupportContactOpen(context.contact_open);
    let body = input.body; let subject: string | null = null; let senderEmail: string | null = null;
    let senderName: string | null = null; let mailboxKey: string | null = null; let apiKey: string | undefined;
    let sender: WhatsAppSender | undefined; let payload: unknown; let templateName: string | null = null;
    if (input.channel === 'whatsapp') {
      if (!contact.whatsapp_number_id) throw new SupportHttpError(409, 'Choose a WhatsApp number for this contact first.');
      const checked = await checkedNumber(contact.whatsapp_number_id); sender = checked.sender;
      const to = whatsappPhone(contact.phone);
      if (input.template_id) {
        const templates = await whatsappTemplates(checked.number);
        const matches = templates.filter(t => t.status === 'APPROVED' && (input.template_id === `${t.name}:${t.language}` || input.template_id === t.name || input.template_id === (t as WhatsAppTemplate & { id?: string }).id));
        const template = matches[0];
        if (!template || matches.length !== 1) throw new SupportHttpError(400, 'Choose one approved template for this number using its template_id.');
        const rendered = templateParameters(template, input.template_vars ?? [], { full_name: contact.name }, 'Serving Foxes');
        body = rendered.body; templateName = template.name;
        payload = { messaging_product: 'whatsapp', to, type: 'template', template: { name: template.name, language: { code: template.language }, components: rendered.components } };
      } else {
        if (body.length > 4096) throw new SupportHttpError(400, 'WhatsApp text messages must be at most 4096 characters.');
        if (!withinWhatsAppWindow(context.last_inbound_at)) throw new SupportHttpError(409, 'The 24-hour WhatsApp reply window is closed. Choose an approved template.');
        payload = { messaging_product: 'whatsapp', to, type: 'text', text: { body } };
      }
    } else {
      if (contact.email_assigned_to !== userId) throw new SupportHttpError(403, 'Admin must assign this contact to you before you can send a Customer Support email.');
      const parsed = parseCustomEmail(input.subject, body); body = parsed.body; subject = parsed.subject;
      if (!contact.email || !z.string().email().safeParse(contact.email).success || /[\r\n]/.test(contact.email)) throw new SupportHttpError(400, 'This contact has no valid email address.');
      // Existing lead_emails has a mandatory lead FK. Do not create Suite leads or relax its constraints.
      if (!context.lead_id) throw new SupportHttpError(409, 'This support contact has no matching Suite lead. The existing email history requires one; no lead was created and nothing was sent.');
      apiKey = process.env['LOVABLE_API_KEY'];
      if (!apiKey) throw new SupportHttpError(503, 'Email sending is not configured.');
      const { supabaseAdmin } = await import('@/integrations/supabase/client.server'); privileged = supabaseAdmin;
      const inbox = await privileged.from('email_inboxes').select('sender_email,sender_name').eq('kind', context.email_kind).single();
      if (inbox.error || !inbox.data.sender_email.trim()) throw new SupportHttpError(409, 'The configured email inbox is not ready.');
      senderEmail = inbox.data.sender_email.trim().toLowerCase(); senderName = inbox.data.sender_name;
      if (/[\r\n]/.test(senderEmail + senderName) || !z.string().email().safeParse(senderEmail).success) throw new SupportHttpError(409, 'The configured sender address is invalid.');
      const mailbox = await resolveSenderMailbox(apiKey, senderEmail); mailboxKey = mailbox.connectionKey;
      if (!mailboxKey) throw new SupportHttpError(409, 'The configured email inbox is not connected. No fallback inbox was used.');
    }
    if (!privileged) { const { supabaseAdmin } = await import('@/integrations/supabase/client.server'); privileged = supabaseAdmin; }
    const claim = await privileged.rpc('support_reserve_send', { p_actor: userId, p_contact: contact.id, p_channel: input.channel });
    if (claim.error) throw new SupportHttpError(claim.error.message.includes('rate limit') ? 429 : 403, claim.error.message);
    reservation = claim.data;
    // Re-read through caller RLS immediately before dispatch: revoked roles, removed contacts and opt-outs fail closed.
    const final = await db.rpc('support_send_context', { p_contact: contact.id });
    if (final.error) throw new SupportHttpError(403, 'Support access or contact availability changed. Nothing sent.');
    const finalContext = contextSchema.parse(final.data); assertSupportContactOpen(finalContext.contact_open);
    if (input.channel === 'email' && finalContext.contact.email_assigned_to !== userId) throw new SupportHttpError(403, 'Your email assignment changed or was removed. Nothing sent.');
    if (finalContext.contact.email !== contact.email || finalContext.contact.phone !== contact.phone || finalContext.contact.whatsapp_number_id !== contact.whatsapp_number_id) throw new SupportHttpError(409, 'Contact details changed. Please reload before sending.');
    if (input.channel === 'whatsapp' && !input.template_id && !withinWhatsAppWindow(finalContext.last_inbound_at)) throw new SupportHttpError(409, 'The WhatsApp reply window closed. Choose an approved template.');
    let threadId: string | null = null;
    if (input.channel === 'whatsapp') {
      if (!sender) throw new SupportHttpError(409, 'No verified WhatsApp sender.');
      providerStarted = true;
      const sent = await whatsappRequest('/messages', payload, sender); messageId = sent.messages?.[0]?.id;
    } else {
      if (!apiKey || !mailboxKey || !senderEmail || !subject || !contact.email) throw new SupportHttpError(409, 'The email inbox is not ready.');
      providerStarted = true;
      const sent = await sendRawEmail(apiKey, mailboxKey, buildRawEmail({ to: contact.email, fromEmail: senderEmail, fromName: senderName ?? '', subject, body }));
      messageId = sent.id; threadId = sent.threadId;
    }
    if (!messageId) throw new Error('The provider returned no message id. Do not resend until the support audit is reviewed.');
    const saved = await privileged.rpc('support_finish_send', {
      p_reservation: reservation, p_message_id: messageId, p_body: body,
      ...(subject !== null ? { p_subject: subject } : {}),
      ...(senderEmail !== null ? { p_sender_email: senderEmail } : {}),
      ...(senderName !== null ? { p_sender_name: senderName } : {}),
      ...(input.channel === 'email' ? { p_kind: context.email_kind } : {}),
      ...(context.lead_id !== null ? { p_lead: context.lead_id } : {}),
      ...(threadId !== null ? { p_thread: threadId } : {}),
      ...(templateName !== null ? { p_template: templateName } : {}),
    });
    if (saved.error) throw new Error('The message was accepted but its history could not be saved. Do not resend; review the private support audit.');
    return supportResponse({ ok: true, message_id: messageId });
  } catch (error) {
    const message = error instanceof z.ZodError ? 'Invalid request fields.' : error instanceof Error ? error.message : 'Support sending failed.';
    if (reservation && privileged) {
      const knownProviderFailure = /WhatsApp \[\d{3}\]|email could not be sent \(\d{3}\)/i.test(message);
      const failure = await privileged.rpc('support_fail_send', { p_reservation: reservation, p_error: message, p_unknown: providerStarted && (!knownProviderFailure || Boolean(messageId)), ...(messageId ? { p_message_id: messageId } : {}) });
      if (failure.error) console.error('Support reservation could not be marked for review.');
    }
    const status = error instanceof SupportHttpError ? error.status : error instanceof z.ZodError ? 400 : message.includes('opted out') ? 403 : providerStarted ? 502 : 400;
    return supportResponse({ ok: false, error: message }, status);
  }
}