import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronDown, ChevronRight, Loader2, MailCheck, Plus, RefreshCw, Send, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { useEmailInboxes, useEmailTemplates, useInboxStatus, type EmailTemplate } from "@/components/LeadEmailButtons";
import { LemlistPanel } from "@/components/LemlistPanel";
import { leadEmailAttachments } from "@/lib/lead-email-attachments";
import { EmailTemplateAttachments } from '@/components/EmailTemplateAttachments';
import { EnergyEmailFooter } from '@/components/EnergyEmailFooter';
import { TemplateWordingFields } from '@/components/TemplateWordingFields';
import { changeTemplateWording } from '@/lib/template-wording';
import { FundingSequencePanel } from '@/components/FundingSequencePanel';
import {useEmailEditAccess} from '@/hooks/useEmailEditAccess';
import {EmailEditingAccessPanel} from '@/components/EmailEditingAccessPanel';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { checkRepliesNow, sendTemplateTest } from "@/lib/lead-email.functions";
import {
  DEFAULT_TEMPLATES,
  LEAD_EMAIL_KINDS,
  LEAD_EMAIL_LABEL,
  renderTemplate,
  TEMPLATE_FIELDS,
  templateChoices,
  templateValues,
  type LeadEmailKind,
} from "@/lib/lead-email";

export function EmailTemplatesPanel({ personal = false }: { personal?: boolean }) {
  const queryClient = useQueryClient();
  const check = useServerFn(checkRepliesNow);
  const [checking, setChecking] = useState(false);
  const { data: status, isFetching } = useInboxStatus();
  const { data: stats } = useQuery({
    queryKey: ["lead-email-stats"],
    queryFn: async () => {
      const count = async (table: "lead_emails" | "lead_email_replies", kind: LeadEmailKind) => {
        const { count: n } = await supabase.from(table).select("id", { count: "exact", head: true }).eq("kind", kind);
        return n ?? 0;
      };
      const out: Record<string, { sent: number; replies: number }> = {};
      for (const kind of LEAD_EMAIL_KINDS) out[kind] = { sent: await count("lead_emails", kind), replies: await count("lead_email_replies", kind) };
      return out;
    },
  });

  return (
    <div className="space-y-4">
      {!personal ? <><EmailEditingAccessPanel/><FundingSequencePanel /></> : null}
      {!personal ? <div className="surface-panel flex flex-wrap items-center gap-3 p-4 text-sm">
        <div className="min-w-0 flex-1">
          <p className="font-medium">Gmail inboxes connected to the platform</p>
          <p className="text-muted-foreground">
            {status ? (status.found.length ? status.found.join(", ") : "None yet") : "Checking…"}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void queryClient.invalidateQueries({ queryKey: ["email-inbox-status"] })}
          disabled={isFetching}
        >
          <RefreshCw className={`size-4 ${isFetching ? "animate-spin" : ""}`} /> Re-check
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={checking}
          onClick={async () => {
            setChecking(true);
            try {
              const r = await check();
              toast.success(r.replies ? `${r.replies} new repl${r.replies === 1 ? "y" : "ies"} found` : "No new replies");
              void queryClient.invalidateQueries({ queryKey: ["lead-email-stats"] });
              void queryClient.invalidateQueries({ queryKey: ["leads"] });
            } catch (e) {
              toast.error(e instanceof Error ? e.message : "Could not check replies");
            } finally {
              setChecking(false);
            }
          }}
          title="Replies are also checked automatically every 5 minutes"
        >
          {checking ? <Loader2 className="size-4 animate-spin" /> : <MailCheck className="size-4" />} Check replies now
        </Button>
      </div> : null}
      {!personal ? <LemlistPanel /> : null}
      <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-2">
        {LEAD_EMAIL_KINDS.map((kind) => (
          <InboxColumn
            key={kind}
            kind={kind}
            personal={personal}
            connected={status?.[kind].connected ?? null}
            sent={stats?.[kind]?.sent ?? 0}
            replies={stats?.[kind]?.replies ?? 0}
          />
        ))}
      </div>
    </div>
  );
}

function InboxColumn({
  kind,
  personal,
  connected,
  sent,
  replies,
}: {
  kind: LeadEmailKind;
  personal: boolean;
  connected: boolean | null;
  sent: number;
  replies: number;
}) {
  const queryClient = useQueryClient();
  const { user, isAdmin } = useAuth();
  const {data:canEdit=false}=useEmailEditAccess();
  const { data: inboxes } = useEmailInboxes();
  const { data: templates } = useEmailTemplates();
  const saved = inboxes?.find((i) => i.kind === kind);
  const [form, setForm] = useState({ sender_email: "", sender_name: "" });
  const [saving, setSaving] = useState(false);
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const list = templateChoices((templates ?? []).filter(t => (t.outreach_scope??'leads')==='leads' && (isAdmin || t.owner_id === user?.id || t.owner_id === null)), kind, []).map((c) => c.template);

  useEffect(() => {
    if (!inboxes) return;
    setForm({ sender_email: saved?.sender_email ?? "", sender_name: saved?.sender_name ?? "Serving Foxes" });
  }, [inboxes, saved]);

  const dirty = !saved || form.sender_email !== saved.sender_email || form.sender_name !== saved.sender_name;

  const saveInbox = async () => {
    const email = form.sender_email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      toast.error("Enter the inbox's email address.");
      return;
    }
    setSaving(true);
    const { error } = await supabase.from("email_inboxes").upsert(
      {
        kind,
        sender_email: email,
        sender_name: form.sender_name.trim(),
        updated_at: new Date().toISOString(),
        updated_by: user?.id ?? null,
      },
      { onConflict: "kind" },
    );
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`${LEAD_EMAIL_LABEL[kind]} inbox saved`);
    void queryClient.invalidateQueries({ queryKey: ["email-inboxes"] });
    void queryClient.invalidateQueries({ queryKey: ["email-inbox-status"] });
  };

  return (
    <div className="surface-panel min-w-0 space-y-4 p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-semibold">{LEAD_EMAIL_LABEL[kind]} emails</h3>
        {connected === null ? null : connected ? (
          <Badge className="bg-success text-success-foreground">Inbox connected</Badge>
        ) : (
          <Badge variant="outline" className="border-warning text-warning">
            Inbox not connected
          </Badge>
        )}
        <span className="ml-auto text-xs text-muted-foreground">
          {sent.toLocaleString()} sent · {replies.toLocaleString()} replies
        </span>
      </div>
      {!personal ? <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <div className="space-y-1.5">
          <Label htmlFor={`${kind}-from`}>Send from (inbox address)</Label>
          <Input
            id={`${kind}-from`}
            type="email"
            placeholder={`${kind}@yourcompany.co.uk`}
            value={form.sender_email}
            onChange={(e) => setForm((f) => ({ ...f, sender_email: e.target.value }))}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${kind}-name`}>Sender name</Label>
          <Input
            id={`${kind}-name`}
            value={form.sender_name}
            onChange={(e) => setForm((f) => ({ ...f, sender_name: e.target.value }))}
          />
        </div>
        <Button variant="outline" onClick={() => void saveInbox()} disabled={saving || !dirty}>
          {saving ? <Loader2 className="size-4 animate-spin" /> : null} Save inbox
        </Button>
      </div> : <p className="break-all text-sm text-muted-foreground">From: {saved?.sender_email || "Inbox not configured"}</p>}

      <div className="space-y-2 border-t border-border pt-4">
        <div className="flex items-center gap-2">
          <div className="min-w-0">
            <p className="text-sm font-semibold">Templates ({list.length})</p>
            <p className="text-xs text-muted-foreground">{personal ? "Shared and personal templates" : "Senders pick one each time; a template goes to a lead only once."}</p>
          </div>
          <Button size="sm" className="ml-auto shrink-0" onClick={() => setAdding(true)} disabled={adding||!canEdit}>
            <Plus className="size-4" /> Add template
          </Button>
        </div>
        {list.length === 0 && !adding ? (
          <p className="rounded-md border border-dashed border-border px-3 py-4 text-center text-sm text-muted-foreground">
            No {LEAD_EMAIL_LABEL[kind]} templates yet.
          </p>
        ) : null}
        {list.map((t, i) => (
          <TemplateEditor
            key={t.id}
            kind={kind}
            ownerId={personal ? user?.id : undefined}
            template={t}
            readOnly={!canEdit}
            index={i + 1}
            open={openId === t.id}
            onToggle={() => setOpenId((id) => (id === t.id ? null : t.id))}
            connected={Boolean(connected)}
          />
        ))}
        {adding ? (
          <TemplateEditor
            kind={kind}
            template={null}
            ownerId={personal ? user?.id : undefined}
            index={list.length + 1}
            open
            onToggle={() => setAdding(false)}
            onCreated={(id) => {
              setAdding(false);
              setOpenId(id);
            }}
            nextOrder={(list.at(-1)?.sort_order ?? 0) + 1}
            connected={Boolean(connected)}
          />
        ) : null}
      </div>
    </div>
  );
}

function TemplateEditor({
  kind,
  ownerId,
  template,
  index,
  open,
  onToggle,
  onCreated,
  nextOrder = 0,
  connected,
  readOnly = false,
}: {
  kind: LeadEmailKind;
  ownerId?: string | undefined;
  template: EmailTemplate | null;
  index: number;
  open: boolean;
  onToggle: () => void;
  onCreated?: (id: string) => void;
  nextOrder?: number;
  connected: boolean;
  readOnly?: boolean;
}) {
  const queryClient = useQueryClient();
  const { profile, user, isAdmin } = useAuth();
  const sendTest = useServerFn(sendTemplateTest);
  const blank = {
    name: `${LEAD_EMAIL_LABEL[kind]} email ${index}`,
    subject: index === 1 ? DEFAULT_TEMPLATES[kind].subject : "",
    body: index === 1 ? DEFAULT_TEMPLATES[kind].body : "Hi {first_name},\n\n\n\nKind regards,\n{caller_name}\nServing Foxes",
  };
  const [form, setForm] = useState(template ? { name: template.name, subject: template.subject, body: template.body } : blank);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (template) setForm({ name: template.name, subject: template.subject, body: template.body });
  }, [template]);

  const dirty = !template || form.name !== template.name || form.subject !== template.subject || form.body !== template.body;
  const values = templateValues(
    { full_name: "Jane Smith", company: "Sample Company Ltd", website: "example.co.uk" },
    profile?.full_name ?? profile?.email,
  );
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["email-templates"] });

  const save = async () => {
    if (!form.name.trim()) return void toast.error("Give the template a name.");
    if (!form.subject.trim() || !form.body.trim()) return void toast.error("Subject and message can't be empty.");
    setSaving(true);
    const row = { name: form.name.trim(), subject: form.subject, body: form.body, updated_at: new Date().toISOString(), updated_by: user?.id ?? null };
    const res = template
      ? await supabase.from("email_templates").update(row).eq("id", template.id).select("id").single()
      : await supabase.from("email_templates").insert({ ...row, kind, sort_order: nextOrder, owner_id: ownerId ?? null }).select("id").single();
    setSaving(false);
    if (res.error) return void toast.error(res.error.message);
    toast.success(`"${row.name}" saved`);
    refresh();
    if (!template) onCreated?.(res.data.id);
  };

  const remove = async () => {
    if (!template) return;
    const { error } = await supabase.from("email_templates").delete().eq("id", template.id);
    if (error) return void toast.error(error.message);
    toast.success(`"${template.name}" deleted`);
    refresh();
  };

  return (
    <div className="rounded-md border border-border">
      <Button variant="ghost" type="button" onClick={onToggle} className="flex h-auto w-full min-w-0 flex-wrap justify-start gap-2 whitespace-normal px-3 py-2 text-left text-sm hover:bg-accent/50">
        {open ? <ChevronDown className="size-4 shrink-0" /> : <ChevronRight className="size-4 shrink-0" />}
        <span className="font-medium">{template ? template.name || "Untitled template" : "New template"}</span>
        {template ? <Badge variant="outline">{template.owner_id ? 'Personal' : 'Shared'}</Badge> : null}
        {template ? <span className="min-w-0 truncate text-xs text-muted-foreground">{template.subject}</span> : null}
      </Button>
      {open ? (
        <div className="space-y-3 border-t border-border p-3">
          <div className="space-y-1.5">
            <Label htmlFor={`${kind}-${template?.id ?? "new"}-name`}>Template name (what senders pick from)</Label>
            <Input
              id={`${kind}-${template?.id ?? "new"}-name`}
              disabled={readOnly}
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${kind}-${template?.id ?? "new"}-subject`}>Subject</Label>
            <Input
              id={`${kind}-${template?.id ?? "new"}-subject`}
              disabled={readOnly}
              value={form.subject}
              onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))}
            />
          </div>
          <TemplateWordingFields id={`${kind}-${template?.id ?? "new"}-wording`} subject={form.subject} body={form.body} disabled={readOnly || saving}
            onChange={(field, value) => setForm(previous => ({ ...previous, ...changeTemplateWording(previous, field, value) }))} />
          <div className="space-y-1.5">
            <Label htmlFor={`${kind}-${template?.id ?? "new"}-body`}>Message</Label>
            <Textarea
              id={`${kind}-${template?.id ?? "new"}-body`}
              disabled={readOnly}
              rows={9}
              value={form.body}
              onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))}
            />
            <div className="flex flex-wrap gap-1.5 text-xs text-muted-foreground">
              Fill-ins:
              {TEMPLATE_FIELDS.map((f) => (
                <Button variant="ghost" size="sm" disabled={readOnly}
                  key={f}
                  type="button"
                  className="rounded border border-border px-1.5 font-mono hover:bg-accent"
                  onClick={() => setForm((prev) => ({ ...prev, body: `${prev.body}{${f}}` }))}
                  title="Add to the end of the message"
                >
                  {`{${f}}`}
                </Button>
              ))}
            </div>
          </div>
          <div className="space-y-1 rounded-md border border-border bg-muted/30 p-3 text-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Preview</p>
            <p className="font-medium">{renderTemplate(form.subject, values)}</p>
            <p className="whitespace-pre-wrap text-muted-foreground">{renderTemplate(form.body, values)}</p>
            <EnergyEmailFooter kind={kind} />
            {leadEmailAttachments(template?.id).map((file) => (
              <a key={file.url} href={file.url} target="_blank" rel="noopener noreferrer" className="block break-words text-primary underline">
                Attachment: {file.filename}
              </a>
            ))}
          </div>
          {template ? <EmailTemplateAttachments templateId={template.id} attachments={template.attachments} readOnly={readOnly} /> : null}
          {!readOnly ? <div className="flex flex-wrap justify-end gap-2">
            {template && (isAdmin||template.owner_id===user?.id) ? (
              <Button variant="ghost" className="mr-auto text-destructive hover:text-destructive" onClick={() => setConfirmDelete(true)}>
                <Trash2 className="size-4" /> Delete
              </Button>
            ) : (
              <Button variant="ghost" className="mr-auto" onClick={onToggle}>
                Cancel
              </Button>
            )}
            {template ? (
              <Button
                variant="outline"
                disabled={testing || dirty || !connected}
                title={dirty ? "Save first" : !connected ? "Connect this inbox first" : `Sends a test to ${profile?.email ?? "you"}`}
                onClick={async () => {
                  setTesting(true);
                  try {
                    const r = await sendTest({ data: { templateId: template.id } });
                    toast.success(`Test sent to ${r.sentTo}`);
                  } catch (e) {
                    toast.error(e instanceof Error ? e.message : "Could not send the test");
                  } finally {
                    setTesting(false);
                  }
                }}
              >
                {testing ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Send test to me
              </Button>
            ) : null}
            <Button onClick={() => void save()} disabled={saving || !dirty}>
              {saving ? <Loader2 className="size-4 animate-spin" /> : null} {template ? "Save" : "Add template"}
            </Button>
          </div> : null}
        </div>
      ) : null}
      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete "{template?.name}"?</AlertDialogTitle>
            <AlertDialogDescription>
              Senders won't be able to pick it any more. Emails already sent with it stay in each lead's timeline.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => void remove()}>Delete template</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
