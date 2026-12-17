import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { assistantScope, assistantOwner, assistantReminders } from './assistant-data';
import { ASSISTANT_PAGE_SIZE, assistantRange } from './follow-up-assistant';

const requestSchema = z.object({
  intent: z.enum(['overdue','today','tomorrow','week','later','urgent','unassigned','mine','all','summary','search']),
  search: z.string().trim().min(1).max(120).optional(),
  callerId: z.string().uuid().optional(),
  mine: z.boolean().optional(),
  cursor: z.object({ at: z.string().datetime({ offset: true }), id: z.string().uuid() }).optional(),
});

/** SELECT-only, using the caller's authenticated RLS client. Never import delivery helpers. */
export const readFollowUpAssistant = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => requestSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const scope = await assistantScope(supabase, userId);
    const manager = scope.admin;
    if (!manager && data.intent === 'unassigned') throw new Error('Only your own follow-ups are available.');
    const owner = assistantOwner(scope, data.intent === 'mine' || data.mine ? userId : data.callerId);
    const now = new Date();
    const reminders = await assistantReminders(supabase, scope, owner);
    const select = (intent: typeof data.intent) => reminders.prospects.map(p => {
      const row = p.lead;
      const range = assistantRange(intent, now);
      if (intent === 'urgent' && !['interested','callback','call back','call_back'].includes(row.last_call_outcome ?? '')) return null;
      if (intent === 'unassigned' && row.assigned_to !== null) return null;
      if (data.search && !`${row.full_name} ${row.company}`.toLowerCase().includes(data.search.toLowerCase())) return null;
      const dated = p.reminders.filter(r => {
        if (r.channel === 'call_script' && !r.lead.follow_up_at) return false;
        const at = Date.parse(r.due_at);
        return Number.isFinite(at) && (!('from' in range) || range.from === undefined || at >= range.from)
          && (!('before' in range) || range.before === undefined || at < range.before);
      });
      const date = dated.map(r => r.due_at).sort()[0];
      return date ? { ...row, follow_up_at: date } : null;
    }).filter((row): row is NonNullable<typeof row> => row !== null);
    if (data.intent === 'summary') {
      const kinds = manager ? ['overdue','today','week','unassigned'] as const : ['overdue','today','week'] as const;
      const counts = kinds.map(kind => [kind, select(kind).length] as const);
      return { kind: 'summary' as const, counts: Object.fromEntries(counts), manager, now: now.toISOString() };
    }
    const rows = select(data.intent).filter(row => !data.cursor || row.follow_up_at > data.cursor.at || (row.follow_up_at === data.cursor.at && row.id > data.cursor.id))
      .sort((a,b) => a.follow_up_at.localeCompare(b.follow_up_at) || a.id.localeCompare(b.id));
    const page = rows.slice(0, ASSISTANT_PAGE_SIZE);
    const ids = [...new Set(page.map(row => row.assigned_to).filter((id): id is string => Boolean(id)))];
    const callers = ids.length ? await supabase.from('profiles').select('id,full_name,email').in('id', ids).order('id').limit(50) : { data: [], error: null };
    if (callers.error) throw new Error('Unable to load caller names. Please retry.');
    const last = page.at(-1);
    return { kind: 'rows' as const, rows: page, callers: (callers.data ?? []).map(person => ({ id: person.id, name: person.full_name || person.email })), manager, now: now.toISOString(), cursor: rows.length > ASSISTANT_PAGE_SIZE && last ? { at: last.follow_up_at, id: last.id } : null };
  });

export type AssistantLead = {
  id: string; full_name: string; company: string | null; phone: string | null;
  follow_up_at: string; follow_up_note: string | null; follow_up_attempts: number;
  last_call_outcome: string | null; last_called_at: string | null; assigned_to: string | null;
  process: string | null; product: string | null;
};

export const readAssistantCallers = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const scope = await assistantScope(supabase, userId);
    if (!scope.admin) return [];
    const result = await supabase.from('profiles').select('id,full_name,email').eq('status','approved').order('full_name').order('id').limit(200);
    if (result.error) throw new Error('Unable to load callers.');
    return (result.data ?? []).map(person => ({ id: person.id, name: person.full_name || person.email }));
  });