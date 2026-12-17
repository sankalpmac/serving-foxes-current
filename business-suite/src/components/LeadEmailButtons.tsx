import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, Loader2, Mail } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { cancelEmailApproval } from "@/lib/email-approval.functions";
import { getEmailInboxStatus, sendLeadEmail } from "@/lib/lead-email.functions";
import {
  canSendLeadEmail,
  firstUnsent,
  isLikelyEmail,
  namedTemplateChoices,
  LEAD_EMAIL_KINDS,
  LEAD_EMAIL_LABEL,
  parseCustomEmail,
  renderTemplate,
  templateChoices,
  templateValues,
  type LeadEmailKind,
} from "@/lib/lead-email";
import { cn } from "@/lib/utils";
import { defaultServiceSubject, formatAmount, parseServiceEmail, renderServiceEmail, SERVICE_OPTIONS, type ServiceId } from "@/lib/service-email";
import { leadEmailAttachments } from "@/lib/lead-email-attachments";
import {useEmailEditAccess} from "@/hooks/useEmailEditAccess";
import { useLeadContactDetails } from '@/hooks/useLeadContactDetails';
import {savedEmailContext} from "@/lib/email-context";
import { EmailTemplateAttachments } from '@/components/EmailTemplateAttachments';
import { EnergyEmailFooter } from '@/components/EnergyEmailFooter';
import { CompanyBrochureAttachment } from '@/components/CompanyBrochureAttachment';
import { TemplateWordingFields } from '@/components/TemplateWordingFields';
import { changeTemplateWording } from '@/lib/template-wording';
import { BUSINESS_TYPE_OPTIONS, type BusinessTypeId } from '@/lib/business-sector-funding';

export type EmailableLead = {
  id: string;
  full_name: string;
  email: string | null;
  company: string | null;
  website?: string | null;
  assigned_to: string | null;
  outreach_scope?: 'leads' | 'new_companies';
  funding_email_sent_at?: string | null;
  funding_email_sent_by?: string | null;
  funding_email_count?: number | null;
  energy_email_sent_at?: string | null;
  energy_email_sent_by?: string | null;
  energy_email_count?: number | null;
};

export type EmailTemplate = {
  id: string;
  kind: string;
  name: string;
  subject: string;
  body: string;
  sort_order: number;
  created_at: string;
  owner_id: string | null;
  attachments: unknown;
  outreach_scope?: string;
};
export type EmailInbox = { kind: string; sender_email: string; sender_name: string };

export function useEmailTemplates() {
  const { user, isApproved } = useAuth();
  return useQuery({
    queryKey: ["email-templates", user?.id],
    enabled: isApproved,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("email_templates")
        .select("id, kind, name, subject, body, sort_order, created_at, owner_id, attachments, outreach_scope")
        .order("sort_order")
        .order("created_at");
      if (error) throw error;
      return (data ?? []) as EmailTemplate[];
    },
  });
}

export function useEmailInboxes() {
  return useQuery({
    queryKey: ["email-inboxes"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("email_inboxes").select("kind, sender_email, sender_name");
      if (error) throw error;
      return (data ?? []) as EmailInbox[];
    },
  });
}

export function useInboxStatus() {
  const fetchStatus = useServerFn(getEmailInboxStatus);
  return useQuery({
    queryKey: ["email-inbox-status"],
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: () => fetchStatus(),
  });
}

function fmt(iso: string) {
  return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function LeadEmailButtons({ lead: originalLead, kinds = ["funding"] as const, templateNames, defaultOpen = false, buttonLabel, dialogTitle }: {
  lead: EmailableLead;
  kinds?: readonly LeadEmailKind[];
  templateNames?: readonly string[];
  defaultOpen?: boolean;
  buttonLabel?: string;
  dialogTitle?: string;
}) {
  const lead = useLeadContactDetails(originalLead);
  const { user, profile, role } = useAuth();
  const allowed = canSendLeadEmail(role, Boolean(user?.id) && lead.assigned_to === user?.id);
  const { data: status } = useInboxStatus();
  const [open, setOpen] = useState<LeadEmailKind | null>(defaultOpen ? kinds[0] ?? null : null);
  if (!allowed) return null;
  const hasEmail = isLikelyEmail(lead.email);

  return (
    <>
      {kinds.map((kind) => {
        const sentAt = kind === "funding" ? lead.funding_email_sent_at : lead.energy_email_sent_at;
        const sentBy = kind === "funding" ? lead.funding_email_sent_by : lead.energy_email_sent_by;
        const count = (kind === "funding" ? lead.funding_email_count : lead.energy_email_count) ?? (sentAt ? 1 : 0);
        const inboxReady = status ? status[kind].connected : false;
        const reason = !hasEmail
          ? "This lead has no valid email"
          : status && !inboxReady
            ? `The ${LEAD_EMAIL_LABEL[kind]} inbox isn't connected yet`
            : null;
        return (
          <Button
            key={kind}
            variant="outline"
            size="sm"
            disabled={Boolean(reason) || !status}
            title={
              reason ??
              (templateNames
                ? "Send the next approval follow-up"
                : sentAt
                ? `${count} ${LEAD_EMAIL_LABEL[kind]} email${count === 1 ? "" : "s"} sent, last ${fmt(sentAt)}${sentBy ? ` by ${sentBy}` : ""}. Click to send another.`
                : `Send a ${LEAD_EMAIL_LABEL[kind]} email`)
            }
            aria-label={`${LEAD_EMAIL_LABEL[kind]} email for ${lead.full_name}`}
            onClick={(e) => {
              e.stopPropagation();
              setOpen(kind);
            }}
            className={cn(
              "inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40",
              !templateNames && sentAt
                ? "border-success/50 bg-success/10 text-success hover:bg-success/20"
                : "border-border text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
          >
            {!templateNames && sentAt ? <Check className="size-3.5" /> : <Mail className="size-3.5" />}
            {buttonLabel ?? (kind === "funding" ? "Service email" : LEAD_EMAIL_LABEL[kind])}
            {!templateNames && count > 1 ? <span className="rounded bg-success/20 px-1 text-[10px] leading-4">{count}</span> : null}
          </Button>
        );
      })}
      {open ? (
        <SendDialog
          lead={lead}
          kind={open}
          callerName={profile?.full_name ?? profile?.email ?? null}
          templateNames={templateNames}
          dialogTitle={dialogTitle}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </>
  );
}

function SendDialog({
  lead,
  kind,
  callerName,
  templateNames,
  dialogTitle,
  onClose,
}: {
  lead: EmailableLead;
  kind: LeadEmailKind;
  callerName: string | null;
  templateNames?: readonly string[] | undefined;
  dialogTitle?: string | undefined;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const send = useServerFn(sendLeadEmail);
  const cancelApproval = useServerFn(cancelEmailApproval);
  const { user, isManager, isAdmin } = useAuth();
  const approvalQuery = useQuery({queryKey:['lead-email-approvals',lead.id,kind,user?.id],queryFn:async()=>{
    const result=await supabase.from('email_send_approvals').select('id,status,requested_by,review_note,error,sent_at,created_at').eq('lead_id',lead.id).eq('kind',kind).order('created_at',{ascending:false}).limit(10);
    if(result.error) throw result.error;
    return result.data;
  },refetchInterval:15000});
  const approval=approvalQuery.data?.find(r=>r.status==='pending') ?? approvalQuery.data?.[0];
  const cancelPending=async()=>{
    if(!approval || busy) return;
    setBusy(true);
    try {await cancelApproval({data:{id:approval.id}});toast.success('Approval request cancelled');await approvalQuery.refetch();}
    catch(error){toast.error(error instanceof Error?error.message:'Could not cancel the request');}
    finally{setBusy(false);void queryClient.invalidateQueries({queryKey:['email-approval-count']});}
  };
  const { data: templates, isLoading: loadingTemplates } = useEmailTemplates();
  const { data: inboxes = [] } = useEmailInboxes();
  const { data: sent, isLoading: loadingSent } = useQuery({
    queryKey: ["lead-sent-templates", lead.id, kind],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("lead_emails")
        .select("template_id, sent_at, template_values")
        .eq("lead_id", lead.id)
        .eq("kind", kind)
        .order("sent_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  const choices = useMemo(() => namedTemplateChoices(templateChoices((templates ?? []).filter(t=>(t.outreach_scope??'leads')===(lead.outreach_scope??'leads')), kind, sent ?? []), templateNames), [templates, kind, sent, lead.outreach_scope, templateNames]);
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const {data:editAccess=false}=useEmailEditAccess();
  const canEdit=editAccess&&lead.outreach_scope!=='new_companies';
  const [details,setDetails]=useState<Record<string,string>|null>(null);
  const [draft,setDraft]=useState<{subject:string;body:string}|null>(null);
  const serviceOnly = kind === "funding" && !templateNames;
  const [mode, setMode] = useState(serviceOnly ? "service" : "template");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [service, setService] = useState<ServiceId>(kind === "energy" ? "energy" : "business_funding");
  const [businessType, setBusinessType] = useState<BusinessTypeId | ''>('');
  const [amount, setAmount] = useState("");
  const [purpose, setPurpose] = useState("working capital");
  const [serviceSubject, setServiceSubject] = useState("");
  const [attachBrochure, setAttachBrochure] = useState(false);
  const [templateName, setTemplateName] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const loading = loadingTemplates || loadingSent;

  useEffect(() => {
    if (!loading && picked === null) setPicked(firstUnsent(choices)?.id ?? null);
  }, [loading, choices, picked]);

  const label = LEAD_EMAIL_LABEL[kind];
  const inbox = inboxes.find((i) => i.kind === kind);
  const chosen = choices.find((c) => c.template.id === picked && !c.sentAt)?.template ?? null;
  const first=[...(sent??[])].reverse()[0];
  const values = details??savedEmailContext(first?.template_values,templateValues(lead,callerName));
  const sentCount = choices.filter((c) => c.sentAt).length;
  const allSent = choices.length > 0 && sentCount === choices.length;
  const custom = canEdit && mode === "custom";
  const serviceMode = mode === "service";
  const serviceFunding = SERVICE_OPTIONS.find((o) => o.id === service)?.funding ?? false;
  let servicePreview: { subject: string; body: string } | null = null;
  let serviceValid = false;
  const serviceInput = { service, amount, purpose, ...(businessType ? { businessType } : {}), ...(serviceSubject ? { subject: serviceSubject } : {}) };
  if (serviceMode) {
    try { parseServiceEmail(serviceInput); serviceValid = true; } catch { /* Keep incomplete drafts unsendable. */ }
    try { servicePreview = renderServiceEmail(serviceInput, values["first_name"] ?? "", true, { company: values["company"] ?? "", callerName: values["caller_name"] ?? "" }); }
    catch { servicePreview = renderServiceEmail({ ...serviceInput, amount: '' }, values["first_name"] ?? "", true, { company: values["company"] ?? "", callerName: values["caller_name"] ?? "" }); }
  }
  const chosenNeedsAmount = !serviceMode && !custom && Boolean(chosen && /\{\s*amount\s*\}/.test(chosen.subject + chosen.body));
  let chosenAmountValid = false;
  try { if (chosenNeedsAmount) { formatAmount(amount); chosenAmountValid = true; } } catch { /* Not sendable until an amount is entered. */ }
  const previewValues = chosenNeedsAmount ? { ...values, amount: chosenAmountValid ? formatAmount(amount) : '£[amount]', purpose: purpose.trim() || 'working capital' } : values;
  const canSend = chosenNeedsAmount && !chosenAmountValid ? false : serviceMode ? serviceValid : custom ? Boolean(subject.trim() && body.trim() && !/[\r\n]/.test(subject)) : Boolean(chosen);

  const rename = async () => {
    if (!chosen || !canEdit || renaming) return;
    const name = (templateName ?? chosen.name).trim();
    if (!name) return void toast.error("Give the template a name.");
    setRenaming(true);
    try {
      const { error } = await supabase.from("email_templates").update({ name, updated_at: new Date().toISOString() }).eq("id", chosen.id).select("id").single();
      if (error) throw error;
      await queryClient.invalidateQueries({ queryKey: ["email-templates"] });
      setTemplateName(null);
      toast.success("Template name saved");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the template name");
    } finally {
      setRenaming(false);
    }
  };

  const go = async () => {
    if (!canSend || busy) return;
    setBusy(true);
    try {
      const message = serviceMode ? { service: parseServiceEmail(serviceInput) } : custom ? { custom: parseCustomEmail(subject, body),...(details?{values:details}:{}) } : chosen ? { templateId: chosen.id,...(chosenNeedsAmount?{funding:{amount,purpose}}:{}),...(canEdit?{...(details?{values:details}:{}),...(draft?{draft:parseCustomEmail(draft.subject,draft.body)}:{})}:{}) } : null;
      if (!message) return;
      const r = await send({ data: { leadId: lead.id, kind, ...message, attachBrochure } as Parameters<typeof send>[0]["data"] });
      if(r.pendingApproval) {
        toast.success('Sent for approval. Your Team Leader or an admin will review it before it goes out.');
        await approvalQuery.refetch();
        void queryClient.invalidateQueries({queryKey:['email-approval-count']});
        return;
      }
      toast.success(`${custom ? "Custom email" : `"${chosen?.name}"`} sent to ${r.sentTo}`);
      void queryClient.invalidateQueries({ queryKey: ["leads"] });
      void queryClient.invalidateQueries({ queryKey: ["my-leads"] });
      void queryClient.invalidateQueries({ queryKey: ["lead-timeline"] });
      void queryClient.invalidateQueries({ queryKey: ["lead-sent-templates", lead.id] });
      void queryClient.invalidateQueries({ queryKey: ["member-reminders"] });
      void queryClient.invalidateQueries({ queryKey: ["prospect-contact-progress", lead.id] });
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not send");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <DialogHeader>
          <DialogTitle>{dialogTitle ?? (kind === "funding" ? "Send a Service email" : `Send a ${label} email`)}</DialogTitle>
          <DialogDescription>
            To <b>{lead.email}</b>{isAdmin ? <> from <b>{inbox?.sender_email || "—"}</b></> : null}. Goes out as a new email.
          </DialogDescription>
        </DialogHeader>
        {approval?<div className="space-y-2 rounded-md border border-border bg-muted p-3 text-sm"><p className="font-medium">Email request: {approval.status==='approved'&&!approval.sent_at?'Approved · sending':approval.status}</p>{approval.review_note?<p>{approval.review_note}</p>:null}{approval.error?<p className="text-destructive">{approval.error}</p>:null}{approval.status==='pending'&&approval.requested_by===user?.id?<Button variant="outline" size="sm" disabled={busy} onClick={()=>void cancelPending()}>Cancel approval request</Button>:null}</div>:null}
        {approvalQuery.isError?<p className="text-destructive">Could not load approval status.</p>:null}
        <details><summary className="cursor-pointer text-sm font-medium">Contact details</summary><div className="mt-3 grid gap-3 sm:grid-cols-2">{[["name","Customer name"],["company","Company"],["caller_name","Member name"]].map(([key,label])=>key?<div key={key} className="space-y-1"><Label htmlFor={`email-detail-${key}`}>{label}</Label><Input id={`email-detail-${key}`} disabled={!canEdit||busy} value={values[key]??""} maxLength={key==="name"?200:100} onChange={e=>{setDetails({...values,[key]:e.target.value,...(key==="name"?{first_name:e.target.value.trim().split(/\s+/)[0]||"there"}:{})});setDraft(null);}}/></div>:null)}</div></details>
        <Tabs value={mode} onValueChange={setMode}>
          <TabsList>
            {!serviceOnly ? <TabsTrigger value="template" disabled={busy}>Templates</TabsTrigger> : null}
            <TabsTrigger value="service" disabled={busy}>Service email</TabsTrigger>
            {canEdit ? <TabsTrigger value="custom" disabled={busy}>Custom email</TabsTrigger> : null}
          </TabsList>
        </Tabs>
        {serviceMode ? (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="service-email-service">Service</Label>
                <Select value={service} disabled={busy} onValueChange={(v) => { setService(v as ServiceId); setServiceSubject(""); }}>
                  <SelectTrigger id="service-email-service"><SelectValue /></SelectTrigger>
                  <SelectContent>{SERVICE_OPTIONS.map((o) => <SelectItem key={o.id} value={o.id}>{o.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                  <Label htmlFor="service-email-business-type">Type of business</Label>
                  <Select value={businessType} disabled={busy} onValueChange={value => {
                    const option = BUSINESS_TYPE_OPTIONS.find(option => option.id === value);
                    if (option) setBusinessType(option.id);
                  }}>
                    <SelectTrigger id="service-email-business-type"><SelectValue placeholder="Choose business type" /></SelectTrigger>
                    <SelectContent>{BUSINESS_TYPE_OPTIONS.map(option => <SelectItem key={option.id} value={option.id}>{option.label}</SelectItem>)}</SelectContent>
                  </Select>
              </div>
              {serviceFunding ? (
                <div className="space-y-1.5">
                  <Label htmlFor="service-email-amount">Amount (£)</Label>
                  <Input id="service-email-amount" inputMode="numeric" placeholder="40,000" value={amount} disabled={busy} onChange={(e) => setAmount(e.target.value)} />
                </div>
              ) : null}
              {serviceFunding ? (
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="service-email-purpose">Funding for</Label>
                  <Select value={purpose} disabled={busy} onValueChange={setPurpose}><SelectTrigger id="service-email-purpose"><SelectValue /></SelectTrigger><SelectContent>{["working capital","cash flow finance","buying assets","expansion"].map((p) => <SelectItem key={p} value={p}>{p[0]!.toUpperCase() + p.slice(1)}</SelectItem>)}</SelectContent></Select>
                </div>
              ) : null}
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="service-email-subject">Subject</Label>
                <Input id="service-email-subject" maxLength={200} value={serviceSubject || servicePreview?.subject || defaultServiceSubject(service)} disabled={busy} onChange={(e) => setServiceSubject(e.target.value)} />
                <p className="text-xs text-muted-foreground">Set automatically from the service. Change it if you need to.</p>
              </div>
            </div>
            {servicePreview ? (
              <div className="space-y-1 rounded-md border border-border bg-muted p-3 text-sm">
                <p className="font-medium">{servicePreview.subject}</p>
                <p className="whitespace-pre-wrap break-words">{servicePreview.body}</p>
              </div>
            ) : null}
            {serviceFunding && !serviceValid ? <p className="text-sm text-destructive">Enter a valid funding amount before requesting approval.</p> : null}
            <p className="text-xs text-muted-foreground">An admin approves this email before it goes out.</p>
          </div>
        ) : custom ? (
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="custom-email-subject">Subject</Label>
              <Input id="custom-email-subject" value={subject} onChange={(e) => setSubject(e.target.value)} disabled={busy} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="custom-email-body">Message</Label>
              <Textarea id="custom-email-body" value={body} onChange={(e) => setBody(e.target.value)} rows={10} disabled={busy} />
            </div>
          </div>
        ) : loading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        ) : choices.length === 0 ? (
          <p className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
            No {label} templates yet. Visit Configure email templates to get started.
          </p>
        ) : (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email-template-choice">Template</Label>
              <Select value={picked ?? ""} disabled={busy || renaming || allSent} onValueChange={id => {setPicked(id);setDraft(null);setTemplateName(null);}}>
                <SelectTrigger id="email-template-choice"><SelectValue placeholder="Choose a template" /></SelectTrigger>
                <SelectContent>{choices.map(({template,sentAt}) => <SelectItem key={template.id} value={template.id} disabled={Boolean(sentAt)}>{template.name}{sentAt ? " · Already sent" : ""}</SelectItem>)}</SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">{sentCount} sent · {choices.length-sentCount} available</p>
            </div>
            <div className="min-w-0 space-y-3 text-sm">
              {chosen ? (
                <>
                  <details><summary className="cursor-pointer text-sm font-medium">Rename template</summary><div className="mt-2 space-y-1.5">
                    <Label htmlFor="selected-email-template-name">Template name</Label>
                    <div className="flex min-w-0 flex-wrap gap-2">
                      <Input className="min-w-0 flex-1" id="selected-email-template-name" disabled={!canEdit || busy || renaming}
                        value={templateName ?? chosen.name} onChange={event => setTemplateName(event.target.value)} />
                      {canEdit ? <Button type="button" variant="outline" size="sm" disabled={busy || renaming || templateName === null || templateName.trim() === chosen.name}
                        onClick={() => void rename()}>{renaming ? <Loader2 className="size-4 animate-spin" /> : null}Save name</Button> : null}
                    </div>
                  </div></details>
                  {chosenNeedsAmount ? (
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div className="space-y-1.5"><Label htmlFor="template-funding-amount">Funding needed (£)</Label><Input id="template-funding-amount" inputMode="numeric" placeholder="40000" disabled={busy} value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
                      <div className="space-y-1.5"><Label htmlFor="template-funding-purpose">Purpose</Label><Select value={purpose} disabled={busy} onValueChange={setPurpose}><SelectTrigger id="template-funding-purpose"><SelectValue /></SelectTrigger><SelectContent>{["working capital","cash flow finance","buying assets","expansion"].map((o) => <SelectItem key={o} value={o}>{o[0]!.toUpperCase() + o.slice(1)}</SelectItem>)}</SelectContent></Select></div>
                      <p className="text-xs text-muted-foreground sm:col-span-2">This email goes to Admin for approval before it is sent.</p>
                    </div>
                  ) : null}
                  <TemplateWordingFields id="selected-email-wording" subject={draft?.subject ?? chosen.subject} body={draft?.body ?? chosen.body} disabled={!canEdit || busy || renaming}
                    onChange={(field, value) => {
                      const next = changeTemplateWording(draft ?? { subject: chosen.subject, body: chosen.body }, field, value);
                      setDraft({ subject: renderTemplate(next.subject, values), body: renderTemplate(next.body, values) });
                    }} />
                  <div className="space-y-2"><Label htmlFor="email-draft-subject">Subject</Label><Input id="email-draft-subject" disabled={!canEdit||busy} value={draft?.subject??renderTemplate(chosen.subject,previewValues)} onChange={e=>setDraft({subject:e.target.value,body:draft?.body??renderTemplate(chosen.body,previewValues)})}/><Label htmlFor="email-draft-body">Message</Label><Textarea id="email-draft-body" rows={10} disabled={!canEdit||busy} value={draft?.body??renderTemplate(chosen.body,previewValues)} onChange={e=>setDraft({subject:draft?.subject??renderTemplate(chosen.subject,previewValues),body:e.target.value})}/></div>
                  {leadEmailAttachments(chosen.id).map((file) => (
                    <a key={file.url} href={file.url} target="_blank" rel="noopener noreferrer" className="block break-words text-primary underline">
                      Attachment: {file.filename}
                    </a>
                  ))}
                  <EmailTemplateAttachments templateId={chosen.id} attachments={chosen.attachments} readOnly />
                </>
              ) : (
                <p className="text-muted-foreground">
                  {allSent ? `Every ${label} template has already been sent to this lead.` : "Pick a template to preview it."}
                </p>
              )}
            </div>
          </div>
        )}
        <EnergyEmailFooter kind={kind} />
        <CompanyBrochureAttachment id={`email-brochure-${lead.id}`} checked={attachBrochure} onChange={setAttachBrochure} disabled={busy} />
        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void go()} disabled={busy || !canSend || (!isManager && approval?.status==='pending' && Boolean(serviceMode || custom || draft || details))}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Mail className="size-4" />}
            Send
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
