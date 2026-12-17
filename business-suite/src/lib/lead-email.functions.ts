import { createServerFn } from "@tanstack/react-start";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { buildRawEmail, gmailConnectionKeys, listMailboxes, resolveSenderMailbox, sendRawEmail, loadEmailAttachments } from "@/lib/gmail.server";
import { energyEmailHtml } from '@/lib/energy-email-footer';
import { leadEmailAttachments, savedEmailAttachments } from "@/lib/lead-email-attachments";
import { canUsePersonalTemplate } from "@/lib/personal-email-templates";
import { isLikelyEmail, LEAD_EMAIL_LABEL, parseCustomEmail, renderTemplate, templateValues, type LeadEmailKind } from "@/lib/lead-email";
import { syncLeadEmailReplies } from "@/lib/lead-email-replies.server";

import {emailContextSchema,savedEmailContext} from "./email-context";
import { assertContactOpen } from './contact-preferences.server';
import { needsEmailApproval } from './email-approval';
import { formatAmount, serviceSenderOverride, parseServiceEmail, renderServiceEmail, SERVICE_EMAIL_NAME, type ServiceEmailInput } from './service-email';

const UUID = /^[0-9a-f-]{36}$/i;

function parseKind(kind: unknown): LeadEmailKind {
  if (kind !== "funding" && kind !== "energy") throw new Error("Unknown email type.");
  return kind;
}

function parseId(value: unknown, what: string) {
  if (typeof value !== "string" || !UUID.test(value)) throw new Error(`Invalid ${what}.`);
  return value;
}

/** Which Funding / Energy inboxes are connected right now. */
export const getEmailInboxStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const apiKey = process.env["LOVABLE_API_KEY"];
    const { data: inboxes } = await context.supabase.from("email_inboxes").select("kind, sender_email");
    const mailboxes = apiKey && gmailConnectionKeys().length ? await listMailboxes(apiKey) : [];
    const connected = new Set(mailboxes.map((m) => m.email));
    const status = (kind: LeadEmailKind) => {
      const sender = (inboxes ?? []).find((t) => t.kind === kind)?.sender_email.trim().toLowerCase() ?? "";
      return { sender, connected: Boolean(sender) && connected.has(sender) };
    };
    return { funding: status("funding"), energy: status("energy"), found: [...connected] };
  });

type LeadEmailInput = { leadId: string; kind: LeadEmailKind; attachBrochure?: boolean; values?: Record<string,string>; draft?: {subject:string;body:string}; service?: ServiceEmailInput; funding?: {amount:string;purpose?:string} } & (
  | { templateId: string; custom?: never }
  | { templateId?: never; custom: { subject: string; body: string } }
);

/** Sends a template or custom email to one authorized lead, as a new email from that inbox. */
export const sendLeadEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: LeadEmailInput) => {
    if (input?.service) return { leadId: parseId(input?.leadId, "lead"), kind: parseKind(input?.kind), attachBrochure: input.attachBrochure === true, templateId: null, custom: null, values: null, draft: null, funding: null, service: parseServiceEmail(input.service) };
    if (input?.custom && input?.templateId) throw new Error("Choose a template or a custom email, not both.");
    return {
    leadId: parseId(input?.leadId, "lead"),
    kind: parseKind(input?.kind),
    attachBrochure: input.attachBrochure === true,
    templateId: input?.custom ? null : parseId(input?.templateId, "template"),
    custom: input?.custom ? parseCustomEmail(input.custom.subject, input.custom.body) : null,
    values: input.values ? emailContextSchema.parse(input.values) : null,
    draft: input.draft ? parseCustomEmail(input.draft.subject,input.draft.body) : null,
    service: null as ServiceEmailInput | null,
    funding: input.funding ? { amount: formatAmount(input.funding.amount), purpose: (String(input.funding.purpose ?? '').trim() || 'working capital').slice(0,80).replace(/[\r\n{}]/g,' ') } : null,
    };
  })
  .handler(async ({ data, context }) => {
    const apiKey = process.env["LOVABLE_API_KEY"];
    if (!apiKey) throw new Error("Email sending is not configured for this project.");
    const label = LEAD_EMAIL_LABEL[data.kind];

    const { data: allowed, error: permError } = await context.supabase.rpc("can_email_lead", { _lead_id: data.leadId });
    if (permError) throw new Error("Could not check your access to this lead.");
    if (!allowed) throw new Error("You can only email leads assigned to you.");
    const company=await context.supabase.from('new_companies').select('company_number').eq('lead_id',data.leadId).limit(1);
    if(company.error)throw company.error;
    const companyLead=Boolean(company.data?.length);
    if(companyLead&&(data.custom||data.draft))throw new Error('Use the saved New Companies template.');
    if (data.custom || data.draft || data.values) {
      const access = await context.supabase.rpc("can_edit_emails", { _user_id: context.userId });
      if (access.error || !access.data) throw new Error("Email editing is currently unavailable. You can still send a saved template.");
    }

    const [{ data: lead }, { data: template }, { data: inbox }, { data: me }, { data: already }] = await Promise.all([
      context.supabase.from("leads").select("id, full_name, email, company, website").eq("id", data.leadId).maybeSingle(),
      data.templateId ? context.supabase.from("email_templates").select("id, kind, name, subject, body, owner_id, attachments, outreach_scope").eq("id", data.templateId).maybeSingle() : Promise.resolve({ data: null }),
      context.supabase.from("email_inboxes").select("sender_email, sender_name").eq("kind", data.kind).maybeSingle(),
      context.supabase.from("profiles").select("full_name, email").eq("id", context.userId).maybeSingle(),
      data.templateId ? context.supabase.from("lead_emails").select("id").eq("lead_id", data.leadId).eq("template_id", data.templateId).limit(1) : Promise.resolve({ data: null }),
    ]);
    if (!lead) throw new Error("Lead not found.");
    if(template&&template.outreach_scope!==(companyLead?'new_companies':'leads'))throw new Error('Choose a template for this prospect group.');
    if (template && !canUsePersonalTemplate(template.owner_id, context.userId)) throw new Error("You can only use your own or shared templates.");
    if (!data.custom && !data.service && (!template || template.kind !== data.kind)) throw new Error(`That ${label} template no longer exists.`);
    if (template && (!template.subject.trim() || !template.body.trim())) throw new Error("This template has no subject or message yet.");
    if (template && already && already.length > 0) throw new Error(`"${template.name}" has already been sent to this lead.`);
    const to = lead.email?.trim() ?? "";
    if (!isLikelyEmail(to)) throw new Error("This lead has no valid email address.");
    const senderOverride = data.service ? serviceSenderOverride(data.kind, data.service.service) : null;
    const sender = (senderOverride ?? inbox?.sender_email ?? "").trim().toLowerCase();
    if (!sender) throw new Error(`The ${label} inbox is not ready yet.`);

    const mailbox = await resolveSenderMailbox(apiKey, sender);
    if (!mailbox.connectionKey) {
      console.error(`No linked mailbox matches the configured lead sender (${mailbox.found.length} connected).`);
      throw new Error(`Not sent: the ${label} inbox (${sender}) isn't connected.`);
    }

    const callerName = me?.full_name ?? me?.email ?? null;
    const first=await context.supabase.from("lead_emails").select("template_values").eq("lead_id",lead.id).eq("kind",data.kind).order("sent_at").limit(1);if(first.error)throw first.error;
    const values = data.values ?? savedEmailContext(first.data[0]?.template_values,templateValues(lead,callerName));
    const needsAmount = /\{\s*amount\s*\}/.test(`${template?.subject ?? ''}${template?.body ?? ''}`);
    if (needsAmount && !data.custom && !data.draft && !data.funding) throw new Error('Enter the funding amount.');
    const fundingFields = 'funding' in data && data.funding ? data.funding : null;
    const renderValues = fundingFields ? { ...values, ...fundingFields } : values;
    const serviceEmail = data.service ? renderServiceEmail(data.service, values["first_name"] ?? lead.full_name.trim().split(/\s+/)[0] ?? "", false, { company: values["company"] ?? lead.company ?? "", callerName: values["caller_name"] ?? callerName ?? "" }) : null;
    const subject = serviceEmail?.subject ?? data.custom?.subject ?? data.draft?.subject ?? renderTemplate(template?.subject ?? "", renderValues);
    const body = serviceEmail?.body ?? data.custom?.body ?? data.draft?.body ?? renderTemplate(template?.body ?? "", renderValues);
    const messageName = data.service ? SERVICE_EMAIL_NAME : data.custom ? "Custom email" : template?.name ?? "Template";
    await assertContactOpen(context.supabase, lead.id);
    const approvalCheck = await context.supabase.rpc('is_email_approver', {_user_id:context.userId});
    if(approvalCheck.error) throw new Error('Could not check email approval permissions.');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    // Service emails always need approval unless an Admin sends them.
    const forceApproval = Boolean(data.service || fundingFields);
    const isAdmin = forceApproval ? (await context.supabase.rpc('has_role', {_user_id:context.userId,_role:'admin'})).data === true : false;
    if(forceApproval ? !isAdmin : needsEmailApproval(data, approvalCheck.data === true)) {
      const pending = await supabaseAdmin.from('email_send_approvals').select('id').eq('lead_id',lead.id).eq('kind',data.kind).eq('status','pending').limit(1);
      if(pending.error) throw pending.error;
      if(pending.data?.length) throw new Error('An email for this lead and inbox is already awaiting approval. Cancel it before submitting another.');
      const inserted = await supabaseAdmin.from('email_send_approvals').insert({lead_id:lead.id,kind:data.kind,template_id:template?.id ?? null,template_name:messageName,mode:data.custom || data.service ? 'custom' : data.draft ? 'draft' : 'values',subject,body,template_values:values,attach_brochure:data.attachBrochure,requested_by:context.userId,requested_by_name:callerName,status:'pending',sender_email:senderOverride}).select('id,requested_by_name').single();
      if(inserted.error) throw new Error(inserted.error.code === '23505' ? 'An email for this lead and inbox is already awaiting approval.' : 'Could not save the approval request. Nothing sent.');
      const { notifyApprovalRequested } = await import('./email-approval-notifications.server');
      await notifyApprovalRequested(supabaseAdmin,apiKey,inserted.data,lead.full_name).catch(()=>console.error('Approval saved; notifications could not be completed.'));
      return {ok:true as const,pendingApproval:true as const};
    }
    const {dispatchLeadEmail} = await import('./lead-email-dispatch.server');
    return dispatchLeadEmail(supabaseAdmin,apiKey,{leadId:lead.id,kind:data.kind,templateId:template?.id ?? null,templateName:messageName,subject,body,values,attachBrochure:data.attachBrochure,requesterId:context.userId,requesterName:callerName,senderEmail:senderOverride});
  });

/** Tests go only to the current user's address; non-admins may test only their own templates. */
export const sendTemplateTest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { templateId: string }) => ({ templateId: parseId(input?.templateId, "template") }))
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    const apiKey = process.env["LOVABLE_API_KEY"];
    if (!apiKey) throw new Error("Email sending is not configured for this project.");
    const [{ data: template }, { data: me }] = await Promise.all([
      context.supabase.from("email_templates").select("kind, subject, body, owner_id, attachments").eq("id", data.templateId).maybeSingle(),
      context.supabase.from("profiles").select("full_name, email").eq("id", context.userId).maybeSingle(),
    ]);
    if (!template) throw new Error("Template not found.");
    const access=await context.supabase.rpc("can_edit_emails",{_user_id:context.userId});if(access.error||!access.data)throw new Error("Email editing is currently unavailable.");
    if (!isAdmin && template.owner_id && template.owner_id !== context.userId) throw new Error("This template is unavailable.");
    const { data: inbox } = await context.supabase
      .from("email_inboxes")
      .select("sender_email, sender_name")
      .eq("kind", template.kind)
      .maybeSingle();
    const sender = inbox?.sender_email.trim().toLowerCase() ?? "";
    if (!sender) throw new Error("Save the inbox address first.");
    if (!me?.email) throw new Error("Your account has no email address.");
    const mailbox = await resolveSenderMailbox(apiKey, sender);
    if (!mailbox.connectionKey) throw new Error(`The inbox ${sender} isn't connected yet.`);
    const values = templateValues({ full_name: "Jane Smith", company: "Sample Company Ltd", website: "example.co.uk" }, me.full_name ?? me.email);
    const stored = savedEmailAttachments(template.attachments);
    const signed = await Promise.all(stored.map(async f => {
      if (f.path.split('/')[1] !== data.templateId) throw new Error('Attachment does not belong to this template.');
      const { data: url, error } = await context.supabase.storage.from('email-template-files').createSignedUrl(f.path, 60);
      if (error || !url) throw new Error('Attachment unavailable. Email not sent.');
      return { ...f, url: url.signedUrl };
    }));
    const attachments = await loadEmailAttachments([...leadEmailAttachments(data.templateId), ...signed]);
    await sendRawEmail(
      apiKey,
      mailbox.connectionKey,
      buildRawEmail({
        to: me.email,
        fromName: inbox?.sender_name ?? "",
        fromEmail: sender,
        subject: `[Test] ${renderTemplate(template.subject, values)}`,
        body: renderTemplate(template.body, values),
        htmlBody: energyEmailHtml(renderTemplate(template.body, values), template.kind),
        attachments,
      }),
    );
    return { ok: true as const, sentTo: me.email };
  });

/** Admin only: checks both inboxes for replies right now. */
export const checkRepliesNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!isAdmin) throw new Error("Only admins can do this.");
    const apiKey = process.env["LOVABLE_API_KEY"];
    if (!apiKey) throw new Error("Email is not configured for this project.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return syncLeadEmailReplies(supabaseAdmin, apiKey);
  });
