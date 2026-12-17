import { createFileRoute } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { AppShell } from '@/components/AppShell';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { Phone, MessageCircle, MessageSquare, Mail } from 'lucide-react';
import { runSupportAction, getSupportActionHistory } from '@/lib/support-actions.functions';
import { getAgentStatus } from '@/lib/voiso.functions';
import { Checkbox } from '@/components/ui/checkbox';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { InterestedLeadsTable } from '@/components/InterestedLeadsTable';
import { WhatsAppInboxPanel } from '@/components/WhatsAppInboxPanel';
import { callSupportSend, canEmailContact, canUseSupport, canUseSupportContacts, SOURCE_LABEL, SUPPORT_STATUSES, type SupportContact, type SupportMessage, type SupportTemplate } from '@/lib/support-portal';

export const Route = createFileRoute('/_authenticated/support')({
  head: () => ({ meta: [
    { title: 'Customer Support — Serving Foxes' },
    { name: 'description', content: 'Serving Foxes customer support: contacts, conversations, services and email assignments.' },
    { property: 'og:title', content: 'Customer Support — Serving Foxes' },
    { property: 'og:description', content: 'Manage support contacts, replies and assignments.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary' },
  ] }),
  component: SupportPage,
});

const fmt = (d: string | null) => d ? new Date(d).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' }) : '';
const statusLabel = (s: string) => SUPPORT_STATUSES.find(x => x.value === s)?.label ?? s;

function SupportPage() {
  const { role } = useAuth();
  if (!canUseSupport(role)) return <AppShell title="Customer Support"><p className="text-muted-foreground">This page is for Admin and Team Leaders only.</p></AppShell>;
  const contacts = canUseSupportContacts(role);
  return (
    <AppShell title="Customer Support" subtitle="Contacts, Interested leads and WhatsApp conversations.">
      <Tabs defaultValue={contacts ? 'contacts' : 'interested'} className="space-y-4">
        <TabsList>
          {contacts ? <TabsTrigger value="contacts">Contacts</TabsTrigger> : null}
          <TabsTrigger value="interested">Interested leads</TabsTrigger>
          <TabsTrigger value="whatsapp">WhatsApp</TabsTrigger>
        </TabsList>
        {contacts ? <TabsContent value="contacts"><SupportPortal /></TabsContent> : null}
        <TabsContent value="interested"><InterestedLeadsTable /></TabsContent>
        <TabsContent value="whatsapp"><WhatsAppInboxPanel /></TabsContent>
      </Tabs>
    </AppShell>
  );
}

function SupportPortal() {
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const counts = useQuery({ queryKey: ['support-counts'], queryFn: async () => {
    const { data, error } = await supabase.rpc('support_status_counts'); if (error) throw error; return (data ?? {}) as Record<string, number>;
  } });
  const list = useQuery({ queryKey: ['support-contacts', status, search], queryFn: async () => {
    const { data, error } = await supabase.rpc('support_list_contacts', { ...(status !== 'all' ? { p_status: status } : {}), ...(search.trim() ? { p_search: search.trim() } : {}) });
    if (error) throw error; return data as unknown as { total: number; unread_count: number; contacts: SupportContact[] };
  } });
  const admins = useQuery({ queryKey: ['support-admins'], queryFn: async () => {
    const { data: roles, error } = await supabase.from('user_roles').select('user_id, role').eq('role', 'admin'); if (error) throw error;
    const ids = [...new Set((roles ?? []).map(r => r.user_id))]; if (!ids.length) return [];
    const { data: profs } = await supabase.from('profiles').select('id, full_name, email').in('id', ids);
    return (profs ?? []).map(p => ({ id: p.id, name: p.full_name || p.email }));
  } });
  const contacts = list.data?.contacts ?? [];
  const current = contacts.find(c => c.id === selected) ?? null;
  const adminName = (id: string | null) => id ? admins.data?.find(a => a.id === id)?.name ?? 'Another team member' : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={status === 'all' ? 'default' : 'outline'} onClick={() => setStatus('all')}>All</Button>
        {SUPPORT_STATUSES.map(s => <Button key={s.value} size="sm" variant={status === s.value ? 'default' : 'outline'} onClick={() => setStatus(s.value)}>{s.label} <span className="ml-1 opacity-70">{counts.data?.[s.value] ?? 0}</span></Button>)}
      </div>
      <div className="grid min-w-0 gap-4 lg:grid-cols-[340px_1fr]">
        <div className="min-w-0 space-y-2 rounded-xl border bg-card p-3">
          <Input placeholder="Search name, phone or email" value={search} onChange={e => setSearch(e.target.value)} />
          <p className="text-xs text-muted-foreground">{list.data ? `${list.data.total} contacts · ${list.data.unread_count} unread` : list.isLoading ? 'Loading…' : list.error ? 'Could not load contacts.' : ''}</p>
          <div className="max-h-[70vh] space-y-1 overflow-y-auto">
            {contacts.map(c => (
              <button key={c.id} onClick={() => setSelected(c.id)} className={cn('w-full rounded-lg border p-2 text-left text-sm transition-colors hover:bg-muted', selected === c.id && 'border-primary bg-muted')}>
                <div className="flex items-center justify-between gap-2"><span className={cn('truncate', c.unread && 'font-semibold')}>{c.name || c.phone || c.email || 'Unnamed'}</span>{c.unread && <span className="size-2 shrink-0 rounded-full bg-primary" />}</div>
                <div className="truncate text-xs text-muted-foreground">{c.last_message_preview || c.email || c.phone}</div>
                <div className="mt-1 flex flex-wrap gap-1"><Badge variant="secondary">{SOURCE_LABEL[c.source] ?? c.source}</Badge><Badge variant="outline">{statusLabel(c.status)}</Badge>{c.email_assigned_to && <Badge variant="outline">Email: {adminName(c.email_assigned_to)}</Badge>}</div>
              </button>
            ))}
            {list.data && !contacts.length && <p className="p-4 text-center text-sm text-muted-foreground">No contacts.</p>}
          </div>
        </div>
        {current ? <ContactPanel key={current.id} contact={current} admins={admins.data ?? []} adminName={adminName} /> : <div className="flex min-h-64 items-center justify-center rounded-xl border bg-card text-sm text-muted-foreground">Choose a contact.</div>}
      </div>
    </div>
  );
}

function ContactPanel({ contact, admins, adminName }: { contact: SupportContact; admins: { id: string; name: string }[]; adminName: (id: string | null) => string | null }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const runAction = useServerFn(runSupportAction);
  const readActions = useServerFn(getSupportActionHistory);
  const readAgent = useServerFn(getAgentStatus);
  const agent = useQuery({ queryKey: ['company-call-status'], queryFn: () => readAgent(), staleTime: 60_000 });
  const refresh = () => { qc.invalidateQueries({ queryKey: ['support-contacts'] }); qc.invalidateQueries({ queryKey: ['support-counts'] }); };
  const rpc = async (fn: string, args: Record<string, unknown>) => { const { error } = await supabase.rpc(fn as never, args as never); if (error) throw error; };
  const act = useMutation({ mutationFn: ({ fn, args }: { fn: string; args: Record<string, unknown> }) => rpc(fn, args), onSuccess: () => { refresh(); toast.success('Saved'); }, onError: (e: Error) => toast.error(e.message) });

  const thread = useQuery({ queryKey: ['support-thread', contact.id], queryFn: async () => {
    const { data, error } = await supabase.rpc('support_thread', { p_contact: contact.id }); if (error) throw error; return (data ?? []) as unknown as SupportMessage[];
  }, refetchInterval: 30_000 });
  const actions = useQuery({ queryKey: ['support-action-history', contact.id], queryFn: () => readActions({ data: { contactId: contact.id } }), refetchInterval: 30_000 });
  const conversation = [...(thread.data ?? []), ...((actions.data?.history ?? []) as unknown as SupportMessage[])].sort((a,b) => a.at.localeCompare(b.at));
  const notes = useQuery({ queryKey: ['support-notes', contact.id], queryFn: async () => {
    const { data, error } = await supabase.from('support_notes' as never).select('id, body, created_at').eq('contact_id', contact.id).order('created_at', { ascending: false }); if (error) throw error; return (data ?? []) as { id: string; body: string; created_at: string }[];
  } });
  const ctx = useQuery({ queryKey: ['support-ctx', contact.id], queryFn: async () => {
    const { data, error } = await supabase.rpc('support_send_context', { p_contact: contact.id }); if (error) throw error; return (data ?? {}) as { contact_open?: boolean; last_inbound_at?: string | null };
  }, refetchInterval: 30_000 });
  const templates = useQuery({ queryKey: ['support-templates', contact.id, contact.whatsapp_number_id], enabled: !!contact.phone, retry: false,
    queryFn: async () => (await callSupportSend({ action: 'templates', contact_id: contact.id })).templates ?? [] });
  const numbers = useQuery({ queryKey: ['support-whatsapp-numbers'], queryFn: async () => {
    const result = await supabase.from('whatsapp_numbers').select('id,display_name,display_number').eq('active', true).eq('account_paused', false).order('display_name').limit(100);
    if (result.error) throw result.error;
    return result.data;
  } });

  const [note, setNote] = useState('');
  const [channel, setChannel] = useState<'whatsapp' | 'email' | 'sms'>(contact.phone ? 'whatsapp' : 'email');
  const [body, setBody] = useState(''); const [subject, setSubject] = useState('');
  const [smsConsent, setSmsConsent] = useState(false);
  const [smsConsentNote, setSmsConsentNote] = useState('');
  const [tpl, setTpl] = useState<string>('none'); const [vars, setVars] = useState<string[]>([]);
  const chosen: SupportTemplate | undefined = templates.data?.find(t => t.template_id === tpl);
  const tplBody = chosen?.components.find(c => c.type === 'BODY')?.text ?? '';
  const varCount = useMemo(() => new Set(tplBody.match(/\{\{\d+\}\}/g) ?? []).size, [tplBody]);
  const windowOpen = !!ctx.data?.last_inbound_at && Date.now() - new Date(ctx.data.last_inbound_at).getTime() < 24 * 3600e3;
  const emailAllowed = canEmailContact(contact, user?.id);
  const contactReady = Boolean(contact.phone) && ctx.data?.contact_open === true;
  const action = useMutation({
    mutationFn: (kind: 'call' | 'sms') => runAction({ data: kind === 'call' ? { channel: 'call', contactId: contact.id } : { channel: 'sms', contactId: contact.id, body, consent: true, consentNote: smsConsentNote } }),
    onSuccess: (_, kind) => {
      toast.success(kind === 'call' ? 'Calling — answer in Voiso' : 'SMS accepted by Twilio; delivery status will update here');
      if (kind === 'sms') setBody('');
      void qc.invalidateQueries({ queryKey: ['support-action-history', contact.id] }); refresh();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const send = useMutation({
    mutationFn: () => {
      if (channel === 'sms') throw new Error('SMS opens in your phone app.');
      return callSupportSend({ action: 'send', contact_id: contact.id, channel,
      body: chosen ? tplBody.replace(/\{\{(\d+)\}\}/g, (_, n) => vars[Number(n) - 1] ?? '') : body,
      ...(channel === 'email' ? { subject } : {}), ...(channel === 'whatsapp' && chosen ? { template_id: chosen.template_id, template_vars: vars.slice(0, varCount) } : {}) });
    },
    onSuccess: () => { toast.success('Sent'); setBody(''); setSubject(''); setTpl('none'); qc.invalidateQueries({ queryKey: ['support-thread', contact.id] }); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const canSend = !send.isPending && ctx.data?.contact_open === true && (channel === 'email' ? emailAllowed && subject.trim() && body.trim() : channel === 'sms' ? false : chosen ? true : windowOpen && body.trim());

  return (
    <div className="min-w-0 space-y-4">
      <div className="rounded-xl border bg-card p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div><h2 className="text-lg font-semibold">{contact.name || 'Unnamed contact'}</h2><p className="text-sm text-muted-foreground">{[contact.phone, contact.email].filter(Boolean).join(' · ')}</p></div>
          <Badge variant="secondary">{SOURCE_LABEL[contact.source] ?? contact.source}</Badge>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" aria-label={`Call ${contact.name || contact.phone}`} disabled={!contactReady || action.isPending || !agent.data?.agentLinked} title={agent.data?.agentLinked ? 'Call through Voiso' : 'Your Voiso agent needs linking'} onClick={() => { if (agent.data?.panelUrl) window.open(agent.data.panelUrl, 'servingfoxes-voiso'); action.mutate('call'); }}><Phone className="size-4"/>{action.isPending && action.variables === 'call' ? 'Calling…' : 'Call'}</Button>
          <Button size="sm" variant="outline" disabled={!contact.phone || ctx.data?.contact_open !== true} onClick={() => { setChannel('whatsapp'); setTpl('none'); document.getElementById('support-message-composer')?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }}><MessageCircle className="size-4"/>WhatsApp</Button>
          <Button size="sm" variant="outline" disabled={!contactReady} onClick={() => { setChannel('sms'); setTpl('none'); document.getElementById('support-message-composer')?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }}><MessageSquare className="size-4"/>SMS</Button>
        </div>
        {agent.error ? <p role="alert" className="text-xs text-destructive">Could not check your phone agent. <Button variant="link" size="sm" onClick={() => void agent.refetch()}>Retry</Button></p> : agent.data && !agent.data.agentLinked ? <p className="text-xs text-muted-foreground">Your Voiso agent needs linking before you can call.</p> : null}
        {ctx.data?.contact_open === false && <p className="rounded-md border border-destructive/40 bg-destructive/10 p-2 text-sm text-destructive">This contact has opted out. Messages are blocked.</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm"><span className="text-muted-foreground">Status</span>
            <Select value={contact.status} onValueChange={v => act.mutate({ fn: 'support_set_status', args: { p_contact: contact.id, p_status: v } })}>
              <SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{SUPPORT_STATUSES.map(s => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}</SelectContent></Select></label>
          <label className="space-y-1 text-sm"><span className="text-muted-foreground">Who may email this contact</span>
            <Select value={contact.email_assigned_to ?? 'none'} onValueChange={v => act.mutate({ fn: 'support_assign_email', args: { p_contact: contact.id, p_user: v === 'none' ? null : v } })}>
              <SelectTrigger><SelectValue placeholder={adminName(contact.email_assigned_to) ?? 'Nobody'} /></SelectTrigger>
              <SelectContent><SelectItem value="none">Nobody (email off)</SelectItem>{admins.map(a => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectContent></Select></label>
        </div>
        <div><p className="mb-2 text-sm text-muted-foreground">Services</p><div className="flex flex-wrap gap-3">
          {contact.services.filter(s => s.active).map(s => <label key={s.id} className="flex items-center gap-2 text-sm"><Switch checked={s.enabled} disabled={contact.receive_everything} onCheckedChange={v => act.mutate({ fn: 'support_set_service', args: { p_contact: contact.id, p_service: s.id, p_enabled: v } })} />{s.name}</label>)}
        </div></div>
      </div>

      <div className="rounded-xl border bg-card p-4">
        <h3 className="mb-2 font-medium">Conversation</h3>
        <div className="max-h-[45vh] space-y-2 overflow-y-auto">
          {thread.isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
          {!thread.isLoading && !actions.isPending && conversation.length === 0 && <p className="text-sm text-muted-foreground">No messages yet.</p>}
          {actions.data?.syncError ? <p role="alert" className="text-xs text-muted-foreground">{actions.data.syncError}</p> : null}
          {actions.error ? <p role="alert" className="text-xs text-destructive">Could not load call and SMS history.</p> : null}
          {conversation.map(m => (
            <div key={m.channel + m.id} className={cn('max-w-[85%] rounded-lg border p-2 text-sm', m.direction === 'outbound' ? 'ml-auto bg-primary/10' : 'bg-muted')}>
              <div className="mb-1 text-xs text-muted-foreground">{{ email: 'Email', whatsapp: 'WhatsApp', sms: 'SMS', call: 'Call' }[m.channel]} · {fmt(m.at)}{m.state ? ` · ${m.state}` : ''}</div>
              {m.subject && <div className="font-medium">{m.subject}</div>}
              <div className="whitespace-pre-wrap break-words">{m.channel === 'call' ? 'Voiso call requested' : m.body}</div>
              {typeof m.failure_reason === 'string' && m.failure_reason ? <p className="mt-1 break-words text-xs text-destructive">{m.failure_reason}</p> : null}
            </div>
          ))}
        </div>
        <div id="support-message-composer" className="mt-4 space-y-2 border-t pt-3">
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant={channel === 'whatsapp' ? 'default' : 'outline'} disabled={!contact.phone} onClick={() => setChannel('whatsapp')}><MessageCircle className="size-4"/>WhatsApp</Button>
            <Button size="sm" variant={channel === 'sms' ? 'default' : 'outline'} disabled={!contactReady} onClick={() => { setChannel('sms'); setTpl('none'); }}><MessageSquare className="size-4"/>SMS</Button>
            <Button size="sm" variant={channel === 'email' ? 'default' : 'outline'} disabled={!contact.email} onClick={() => { setChannel('email'); setTpl('none'); }}><Mail className="size-4"/>Email</Button>
          </div>
          {channel === 'email' && !emailAllowed && <p className="text-sm text-muted-foreground">Email is off. An Admin must assign this contact to you first.</p>}
          {channel === 'whatsapp' && <>
            <Select value={contact.whatsapp_number_id ?? 'none'} onValueChange={value => act.mutate({ fn: 'support_set_whatsapp_number', args: { p_contact: contact.id, p_number: value === 'none' ? null : value } })}>
              <SelectTrigger aria-label="Support WhatsApp sending number"><SelectValue placeholder="Choose a WhatsApp sending number"/></SelectTrigger>
              <SelectContent><SelectItem value="none">Choose a sending number</SelectItem>{numbers.data?.map(number => <SelectItem key={number.id} value={number.id}>{number.display_name} · {number.display_number}</SelectItem>)}</SelectContent>
            </Select>
            {numbers.error ? <p role="alert" className="text-xs text-destructive">Could not load WhatsApp sending numbers.</p> : null}
            {!windowOpen && <p className="text-sm text-muted-foreground">No reply in the last 24 hours, so choose an approved template.</p>}
            <Select value={tpl} onValueChange={v => { setTpl(v); setVars([]); }}>
              <SelectTrigger><SelectValue placeholder="Template" /></SelectTrigger>
              <SelectContent><SelectItem value="none">{windowOpen ? 'Free text' : 'Choose a template'}</SelectItem>{templates.data?.map(t => <SelectItem key={t.template_id} value={t.template_id}>{t.name} ({t.language})</SelectItem>)}</SelectContent>
            </Select>
            {templates.error && <p className="text-xs text-muted-foreground">Templates unavailable: {(templates.error as Error).message}</p>}
          </>}
          {channel === 'email' && <Input placeholder="Subject" value={subject} onChange={e => setSubject(e.target.value)} disabled={!emailAllowed} />}
          {channel === 'whatsapp' && chosen ? <>
            <p className="whitespace-pre-wrap rounded-md border bg-muted p-2 text-sm">{tplBody}</p>
            {Array.from({ length: varCount }, (_, i) => <Input key={i} placeholder={`Value {{${i + 1}}}`} value={vars[i] ?? ''} onChange={e => setVars(v => { const n = [...v]; n[i] = e.target.value; return n; })} />)}
          </> : <Textarea rows={4} aria-label={channel === 'sms' ? 'SMS message' : 'Message'} maxLength={channel === 'sms' ? 1573 : 50000} placeholder="Write a message" value={body} onChange={e => setBody(e.target.value)} disabled={channel === 'email' ? !emailAllowed : channel === 'sms' ? !contactReady : !windowOpen} />}
          {channel === 'sms' ? <>
            <label className="flex items-center gap-2 text-sm"><Checkbox checked={smsConsent} onCheckedChange={value => setSmsConsent(value === true)}/>Customer agreed to receive SMS</label>
            <Input aria-label="SMS consent note" placeholder="When and how the customer agreed" maxLength={1000} value={smsConsentNote} onChange={event => setSmsConsentNote(event.target.value)}/>
            <Button disabled={!contactReady || !body.trim() || !smsConsent || !smsConsentNote.trim() || action.isPending} onClick={() => action.mutate('sms')}><MessageSquare className="size-4"/>{action.isPending ? 'Sending…' : 'Send SMS'}</Button>
          </> : <Button disabled={!canSend} onClick={() => send.mutate()}>{send.isPending ? 'Sending…' : 'Send'}</Button>}
        </div>
      </div>

      <div className="rounded-xl border bg-card p-4 space-y-2">
        <h3 className="font-medium">Notes</h3>
        <div className="flex gap-2"><Input placeholder="Add a note" value={note} onChange={e => setNote(e.target.value)} />
          <Button disabled={!note.trim()} onClick={() => act.mutate({ fn: 'support_add_note', args: { p_contact: contact.id, p_body: note.trim() } }, { onSuccess: () => { setNote(''); qc.invalidateQueries({ queryKey: ['support-notes', contact.id] }); } })}>Add</Button></div>
        {notes.data?.map(n => <div key={n.id} className="rounded-md border p-2 text-sm"><div className="text-xs text-muted-foreground">{fmt(n.created_at)}</div>{n.body}</div>)}
      </div>
    </div>
  );
}
