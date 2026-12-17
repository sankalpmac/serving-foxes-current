import { DateTime } from 'luxon';
import { CLOSED_CONVERSATION_OUTCOMES, followUpBucket, followUpDayBounds, needsCallbackDate } from './followups';

export const ASSISTANT_PAGE_SIZE = 50;
/** Database case-insensitive regex mirrors conversationClosed's trim/space normalization. */
export const ASSISTANT_CLOSED_OUTCOME_PATTERN = `^[[:space:]]*(${CLOSED_CONVERSATION_OUTCOMES.map(outcome => outcome.replaceAll('_', '[ _]')).join('|')})[[:space:]]*$`;
export type AssistantIntent = 'overdue' | 'today' | 'tomorrow' | 'week' | 'later' | 'urgent' | 'unassigned' | 'mine' | 'all' | 'summary' | 'search' | 'unknown';
export type AssistantRequest = { intent: AssistantIntent; search?: string; callerId?: string; mine?: boolean };
export type AssistantCaller = { id: string; name: string };
export const ASSISTANT_FALLBACK = 'I can show: overdue follow-ups, due today, tomorrow, next 7 days, urgent prospects, my follow-ups, a company search or a summary.';

export function matchAssistantIntent(text: string, managers = false, callers: readonly AssistantCaller[] = []): AssistantRequest {
  const input = text.trim().toLowerCase();
  const caller = managers ? callers.find(person => person.name && input.includes(person.name.toLowerCase())) : undefined;
  const mine = /\b(my|mine)\b/.test(input);
  let intent: AssistantIntent = 'unknown';
  if (/\bunassigned\b/.test(input)) {
    if (!managers) return { intent: 'unknown' };
    intent = 'unassigned';
  }
  else if (/\bsummary\b/.test(input)) intent = 'summary';
  else if (/\boverdue\b/.test(input)) intent = 'overdue';
  else if (/\btomorrow\b/.test(input)) intent = 'tomorrow';
  else if (/\btoday\b/.test(input)) intent = 'today';
  else if (/\b(week)\b|next 7 days/.test(input)) intent = 'week';
  else if (/\b(urgent|interested|callback)\b/.test(input)) intent = 'urgent';
  else if (/\blater\b/.test(input)) intent = 'later';
  else if (mine) intent = 'mine';
  else if (caller || /^(all|who.*follow.?up|follow.?ups)/.test(input)) intent = 'all';
  const search = input.match(/^(?:company|search|find)\s+(.+)$/)?.[1]?.trim();
  if (search) return { intent: 'search', search, ...(caller ? { callerId: caller.id } : {}), ...(mine ? { mine: true } : {}) };
  // A bare company name is a search; questions or unrelated commands stay a fallback.
  if (intent === 'unknown' && !/[?]/.test(input) && !/^(what|why|how|who|can|could|please|send|call|schedule|enrol|delete)\b/.test(input) && /^[\p{L}\p{N}&'. -]{2,120}$/u.test(input)) return { intent: 'search', search: input };
  return { intent, ...(caller ? { callerId: caller.id } : {}), ...(mine ? { mine: true } : {}) };
}

export function assistantBucket(at: string, now = new Date()) {
  const bucket = followUpBucket(at, now, 'Europe/London');
  if (bucket === 'overdue') return 'overdue';
  if (bucket === 'today') return Date.parse(at) < now.getTime() ? 'today-passed' : 'today-later';
  if (bucket === 'none') return 'none';
  const bounds = followUpDayBounds(now, 'Europe/London');
  if (Date.parse(at) < bounds.afterTomorrow) return 'tomorrow';
  return Date.parse(at) < bounds.weekEnd ? 'week' : 'later';
}

export function overdueDays(at: string, now = new Date()) {
  const date = DateTime.fromISO(at, { zone: 'Europe/London' }).startOf('day');
  const today = DateTime.fromJSDate(now, { zone: 'Europe/London' }).startOf('day');
  return date.isValid ? Math.max(0, Math.round(today.diff(date, 'days').days)) : 0;
}

export function assistantPriority(outcome: string | null) {
  const normalized = (outcome ?? '').trim().toLowerCase().replaceAll('_', ' ');
  if (needsCallbackDate(normalized) || normalized === 'call back') return 'High priority';
  return null;
}

export function assistantRange(intent: AssistantIntent, now: Date) {
  const bounds = followUpDayBounds(now, 'Europe/London');
  switch (intent) {
    case 'overdue': return { before: bounds.today };
    case 'today': return { from: bounds.today, before: bounds.tomorrow };
    case 'tomorrow': return { from: bounds.tomorrow, before: bounds.afterTomorrow };
    case 'week': return { from: bounds.tomorrow, before: bounds.weekEnd };
    case 'later': return { from: bounds.weekEnd };
    default: return {};
  }
}