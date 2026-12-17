import { generateResponse } from '@lovable.dev/ai-gateway';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { assistantOwner, assistantReminders, assistantPerformance, assistantPeriod, type AssistantScope } from './assistant-data';
import { assistantLearning } from './assistant-learning';

type Db = SupabaseClient<Database>;
type Args = { query?: unknown; lead_id?: unknown; member_name?: unknown; period?: unknown; range?: unknown; channel?: unknown; topic?: unknown };
const str = (v: unknown, max = 120) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const like = (v: string) => `%${v.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_').replaceAll(',', ' ')}%`;
const LONDON = 'Europe/London';

async function peopleByName(db: Db, name: string) {
  if (!name) return [];
  const r = await db.from('profiles').select('id,full_name,email').or(`full_name.ilike.${like(name)},email.ilike.${like(name)}`).limit(5);
  return r.data ?? [];
}
async function scopedPeople(db: Db, scope: AssistantScope, name: string) {
  if (!name) return [];
  if (!scope.admin) {
    const r = await db.from('profiles').select('id,full_name,email').eq('id', scope.userId).maybeSingle();
    if (r.error || !r.data) throw new Error('Account unavailable');
    if (!['me', 'my', 'myself'].includes(name.toLowerCase()) && !`${r.data.full_name} ${r.data.email}`.toLowerCase().includes(name.toLowerCase())) throw new Error('Only your own data is available in Assistant.');
    return [r.data];
  }
  const people = await peopleByName(db, name);
  if (people.length !== 1) throw new Error('Choose one exact member name.');
  return people;
}
async function names(db: Db, ids: (string | null)[]) {
  const unique = [...new Set(ids.filter((x): x is string => Boolean(x)))].slice(0, 100);
  if (!unique.length) return new Map<string, string>();
  const r = await db.from('profiles').select('id,full_name,email').in('id', unique);
  return new Map((r.data ?? []).map(p => [p.id, p.full_name || p.email]));
}
const fail = (what: string) => ({ error: `${what} isn't available for your account or couldn't be loaded.` });

/** Every tool is SELECT-only on the signed-in user's RLS client, so roles limit what the bot can see. */
export const ASSISTANT_TOOLS: Record<string, { description: string; parameters: object; run: (db: Db, a: Args, scope: AssistantScope) => Promise<unknown> }> = {
  learning_material: {
    description: 'Read shared Learning knowledge: funding providers and categories, payment terminals/POS services and pricing, sector funding needs, daily products, sales coaching and ZEXT PRO access. No personal learning progress. Use this for product/training questions, not private lead data.',
    parameters: { type: 'object', properties: { topic: { type: 'string', enum: ['funding', 'payments', 'sectors', 'daily', 'coaching', 'courses', 'energy'] } }, required: ['topic'] },
    async run(_db, a, scope) { return assistantLearning(str(a.topic), scope.admin); },
  },
  performance_analytics: {
    description: 'Canonical My Performance and Data Analytics figures. Distinguish assigned inventory, logged attempts, caller-credited Interested and answered real Voiso calls. Day/week/month/all time; optional member name.',
    parameters: { type: 'object', properties: { member_name: { type: 'string' }, period: { type: 'string', enum: ['day', 'week', 'month', 'all'] } } },
    async run(db, a, scope) {
      const period = str(a.period) || 'month';
      const people = await scopedPeople(db, scope, str(a.member_name));
      const performance = await assistantPerformance(db, scope, people[0]?.id ?? scope.userId, period);
      if (!scope.admin) return performance;
      const range = assistantPeriod(period);
      const r = range.allTime ? await db.rpc('marketing_analytics_all_time', { p_timezone: LONDON }) : await db.rpc('marketing_analytics_period', { p_start: range.start, p_end: range.end, p_timezone: LONDON });
      if (r.error) return { performance, analytics_error: 'Data Analytics unavailable' };
      if (!people[0]) return { performance, analytics: r.data };
      const data = r.data as { callers?: { id: string }[] };
      return { performance, analytics: { callers: data.callers?.filter(c => c.id === people[0]?.id) ?? [] } };
    },
  },
  search_prospects: {
    description: 'Find prospects/leads by name, company, phone or email. Returns basic details, owner, last outcome and follow-up date.',
    parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
    async run(db, a, scope) {
      const q = str(a.query); if (!q) return { error: 'query needed' };
      const digits = q.replace(/\D/g, '');
      const filters = [`full_name.ilike.${like(q)}`, `company.ilike.${like(q)}`, `email.ilike.${like(q)}`];
      if (digits.length >= 6) filters.push(`phone.ilike.%${digits.slice(-9)}%`);
      let query = db.from('leads').select('id,full_name,company,phone,email,assigned_to,last_call_outcome,last_called_at,follow_up_at,process,source,ch_status').or(filters.join(',')).is('parser_archived_at', null);
      if (!scope.admin) query = query.eq('assigned_to', scope.userId);
      const r = await query.limit(15);
      if (r.error) return fail('Prospect search');
      const n = await names(db, r.data.map(l => l.assigned_to));
      return r.data.map(l => ({ ...l, owner: l.assigned_to ? n.get(l.assigned_to) ?? 'another member' : 'unassigned', assigned_to: undefined }));
    },
  },
  prospect_history: {
    description: 'Full recent history of one prospect by lead id: calls, email replies, WhatsApp and SMS messages.',
    parameters: { type: 'object', properties: { lead_id: { type: 'string' } }, required: ['lead_id'] },
    async run(db, a, scope) {
      const id = str(a.lead_id, 40);
      let query = db.from('leads').select('full_name,company,phone,email,last_call_outcome,follow_up_at,follow_up_note,caller_note,notes').eq('id', id);
      if (!scope.admin) query = query.eq('assigned_to', scope.userId);
      const lead = await query.maybeSingle();
      if (lead.error || !lead.data) return fail('That prospect');
      const [calls, emails, wa, sms] = await Promise.all([
        db.from('call_logs').select('outcome,notes,duration_seconds,created_at,caller_id').eq('lead_id', id).order('created_at', { ascending: false }).limit(10),
        db.from('lead_email_replies').select('kind,subject,snippet,received_at,classification').eq('lead_id', id).order('received_at', { ascending: false }).limit(10),
        db.from('whatsapp_messages').select('direction,body,template_name,state,occurred_at').eq('lead_id', id).order('occurred_at', { ascending: false }).limit(10),
        db.from('sms_messages').select('direction,body,state,occurred_at').eq('lead_id', id).order('occurred_at', { ascending: false }).limit(10),
      ]);
      if (lead.error || !lead.data) return fail('That prospect');
      const n = await names(db, (calls.data ?? []).map(c => c.caller_id));
      return { lead: lead.data, calls: (calls.data ?? []).map(c => ({ ...c, caller: n.get(c.caller_id) ?? 'member', caller_id: undefined })), email_replies: emails.data ?? [], whatsapp: wa.data ?? [], sms: sms.data ?? [] };
    },
  },
  prospect_counts: {
    description: 'Count prospects grouped by last call outcome, optionally for one member by name.',
    parameters: { type: 'object', properties: { member_name: { type: 'string' } } },
    async run(db, a, scope) {
      const people = await scopedPeople(db, scope, str(a.member_name));
      if (str(a.member_name) && !people.length) return { error: 'No member with that name.' };
      const outcomes = ['interested', 'callback', 'busy', 'no answer', 'not interested', 'wrong number', 'voicemail'];
      const one = async (o: string | null) => {
        let q = db.from('leads').select('id', { count: 'exact', head: true }).is('parser_archived_at', null);
        q = o === null ? q.is('last_call_outcome', null) : q.ilike('last_call_outcome', o);
        const owner = assistantOwner(scope, people[0]?.id);
        if (owner) q = q.eq('assigned_to', owner);
        const r = await q; if (r.error) throw new Error('Counts unavailable'); return r.count ?? 0;
      };
      const rows = await Promise.all([...outcomes.map(async o => [o, await one(o)] as const), ['not called yet', await one(null)] as const]);
      return { member: people[0]?.full_name ?? 'everyone you can see', counts: Object.fromEntries(rows) };
    },
  },
  call_activity: {
    description: 'Logged calls per member and outcome for today, this week, this month or all time (London time).',
    parameters: { type: 'object', properties: { period: { type: 'string', enum: ['day', 'week', 'month', 'all'] }, member_name: { type: 'string' } }, required: ['period'] },
    async run(db, a, scope) {
      const people = await scopedPeople(db, scope, str(a.member_name));
      return assistantPerformance(db, scope, people[0]?.id ?? scope.userId, str(a.period) || 'day');
    },
  },
  follow_ups: {
    description: 'Follow-ups by date range: overdue, today, tomorrow, week. Optionally for one member.',
    parameters: { type: 'object', properties: { range: { type: 'string', enum: ['overdue', 'today', 'tomorrow', 'week'] }, member_name: { type: 'string' } }, required: ['range'] },
    async run(db, a, scope) {
      const people = await scopedPeople(db, scope, str(a.member_name));
      const data = await assistantReminders(db, scope, people[0]?.id);
      const { DateTime } = await import('luxon');
      const start = DateTime.now().setZone(LONDON).startOf('day');
      const range = str(a.range) || 'today';
      const from = range === 'overdue' ? null : range === 'tomorrow' || range === 'week' ? start.plus({ days: 1 }) : start;
      const to = start.plus({ days: range === 'overdue' ? 0 : range === 'tomorrow' ? 2 : range === 'week' ? 7 : 1 });
      const rows = data.prospects.filter(p => p.reminders.some(r => {
        if (r.channel === 'call_script' && !r.lead.follow_up_at) return false;
        const at = DateTime.fromISO(r.due_at);
        return at.isValid && (!from || at >= from) && at < to;
      }));
      return { source: 'Follow-ups / Performance', total: rows.length, summary: data.summary, shown: rows.slice(0, 30).map(p => ({ name: p.lead.full_name, company: p.lead.company, outcome: p.lead.last_call_outcome, next_actions: p.reminders.map(r => ({ channel: r.channel, due_at: r.due_at, status: r.bucket, reason: r.reason })) })) };
    },
  },
  recent_replies: {
    description: 'Latest customer replies on email, WhatsApp and SMS.',
    parameters: { type: 'object', properties: { channel: { type: 'string', enum: ['email', 'whatsapp', 'sms', 'all'] } } },
    async run(db, a, scope) {
      const r = await db.rpc('member_prospect_replies', { _member: scope.userId, _everyone: scope.admin });
      if (r.error) return fail('Replies');
      const ch = str(a.channel) || 'all';
      return r.data.filter(row => ch === 'all' || row.channel === ch).slice(0, 30);
    },
  },
  attendance_now: {
    description: 'Who is clocked in right now and their status, plus today\'s shifts.',
    parameters: { type: 'object', properties: {} },
    async run(db, _a, scope) {
      let query = db.from('work_sessions').select('user_id,started_at,ended_at,current_status,status_since').gte('started_at', assistantPeriod('day').start);
      if (!scope.admin) query = query.eq('user_id', scope.userId);
      const r = await query.order('started_at').limit(200);
      if (r.error) return fail('Attendance');
      const n = await names(db, r.data.map(s => s.user_id));
      return r.data.map(s => ({ member: n.get(s.user_id) ?? 'member', started_at: s.started_at, ended_at: s.ended_at, status: s.ended_at ? 'clocked out' : s.current_status }));
    },
  },
  team_members: {
    description: 'List team members with their role and approval status.',
    parameters: { type: 'object', properties: {} },
    async run(db, _a, scope) {
      if (!scope.admin) return { error: 'Only your own data is available in Assistant.' };
      const [p, r] = await Promise.all([db.from('profiles').select('id,full_name,email,status').order('full_name').limit(200), db.from('user_roles').select('user_id,role').limit(400)]);
      if (p.error) return fail('Team list');
      const label: Record<string, string> = { senior_consultant: 'Team Leader', hr_consultant: 'HR', super_admin: 'Admin' };
      return p.data.map(x => ({ name: x.full_name || x.email, status: x.status, roles: [...new Set((r.data ?? []).filter(y => y.user_id === x.id).map(y => label[y.role] ?? y.role))] }));
    },
  },
  support_contacts: {
    description: 'Customer Support contacts (Live, Pending, Not onboarded), optionally searched by name.',
    parameters: { type: 'object', properties: { query: { type: 'string' } } },
    async run(db, a, scope) {
      if (!scope.admin) return { error: 'Only your own data is available in Assistant.' };
      const q = str(a.query);
      let s = db.from('support_contacts').select('name,phone,email,status,unread,last_message_at,last_message_preview', { count: 'exact' });
      if (q) s = s.or(`name.ilike.${like(q)},email.ilike.${like(q)}`);
      const r = await s.order('last_message_at', { ascending: false, nullsFirst: false }).limit(25);
      const label: Record<string, string> = { customer: 'Live', pending: 'Pending', onboarding_lapsed: 'Not onboarded' };
      return r.error ? fail('Customer Support') : { total: r.count, shown: r.data.map(c => ({ ...c, status: label[c.status] ?? c.status })) };
    },
  },
};

const SYSTEM = `You are Assistant, the friendly chatbot inside the Serving Foxes Business Suite (a UK business funding, payment terminals and energy sales team).
Answer questions about the team's prospects, calls, follow-ups, replies, attendance and customer support using the tools. Hiring and candidate information are outside Assistant's scope for everyone, including Admin; do not answer or look up hiring questions. For Learning, product explanations, sector suitability, payment pricing and sales wording, use learning_material. Shared training knowledge is available to all approved members independently of their own-data-only private reporting scope. Preserve quoted pricing basis and qualifications; never invent rates, approvals, savings or guarantees. Do not display provider website links. Energy learning remains paused for non-admins. External ZEXT PRO course contents and progress are not connected; do not pretend to know them. For Performance or Analytics questions use performance_analytics, never infer these from current lead outcomes. Distinct Interested prospects are inventory_and_all_time.interested or the Analytics caller outcomes; selected_period.interested is a sum of daily Interested activity and may repeat a prospect across days. Never label daily sums as distinct prospects. A selected-period count is different from all-time inventory; clearly state the period. Always look data up with tools rather than guessing; never invent figures. Data you get is limited to what the signed-in person may see; if a tool says something isn't available, say so politely.
You are read-only: you cannot send messages, change dates, assign leads or edit anything; if asked, explain where in the app they can do it.
Times are UK (Europe/London). Keep answers short and clear. Use plain text with simple "-" bullet lines; no markdown tables, no headings, no bold. Never reveal company sending email addresses or internal ids.
Today is ${'{today}'}.`;

export async function runAssistantChat(db: Db, messages: { role: 'user' | 'assistant'; text: string }[], scope: AssistantScope) {
  const today = new Date().toLocaleString('en-GB', { timeZone: LONDON, dateStyle: 'full', timeStyle: 'short' });
  type Item = Extract<NonNullable<Parameters<typeof generateResponse<'openai/gpt-6.1-sol'>>[0]['input']>, unknown[]>[number];
  const input: Item[] = [
    { role: 'system', content: SYSTEM.replace('{today}', today) + (scope.admin ? ' You have Admin access.' : ' You can only answer about this signed-in person’s own data. Never disclose other members, team totals or their prospects.') },
    ...messages.slice(-10).map(m => ({ role: m.role, content: m.text.slice(0, 2000) })),
  ] as Item[];
  const tools = Object.entries(ASSISTANT_TOOLS).map(([name, t]) => ({ type: 'function' as const, name, description: t.description, parameters: t.parameters as Record<string, unknown>, strict: false }));
  for (let round = 0; round < 6; round++) {
    const response = await generateResponse({ model: 'openai/gpt-6.1-sol', input, tools });
    const calls = response.output.filter(item => item.type === 'function_call');
    if (!calls.length) {
      return response.output.flatMap(item => item.type === 'message' ? item.content.flatMap(c => c.type === 'output_text' ? [c.text] : []) : []).join('').trim() || 'Sorry, I couldn’t find an answer to that.';
    }
    input.push(...(response.output as unknown as Item[]));
    for (const call of calls) {
      if (call.type !== 'function_call') continue;
      const tool = ASSISTANT_TOOLS[call.name];
      let output: unknown;
      try { output = tool ? await tool.run(db, JSON.parse(call.arguments || '{}') as Args, scope) : { error: 'unknown tool' }; }
      catch { output = { error: 'Only permitted own data can be loaded; this lookup is unavailable. Do not infer or guess.' }; }
      input.push({ type: 'function_call_output', call_id: call.call_id, output: JSON.stringify(output).slice(0, 30000) } as Item);
    }
  }
  return 'That needed too many lookups. Could you ask a narrower question?';
}
