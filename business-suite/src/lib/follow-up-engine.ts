import { DateTime } from 'luxon';

export const PRODUCTS = ['account_opening', 'card_terminals', 'energy', 'funding'] as const;
export type Process = typeof PRODUCTS[number];
export type Product = Process | 'bank_account';
export const PRODUCT_LABEL: Record<Product, string> = { funding: 'Funding process', energy: 'Energy process', bank_account: 'Account opening (new business account)',account_opening:'Account opening (new business account)',card_terminals:'Card terminals process' };
export const canonicalProcess=(value:Product):Process=>value==='bank_account'?'account_opening':value;
export const INBOUND_OFFSETS=[0,0,1,2,4,6,9,13,18,24,30,36,42] as const;
export function enrolmentSkip(process:Process|null,direction:'inbound'|'outbound',called:boolean,verifiedInbound:boolean){return !process?'Choose a process before enrolment':!called&&!(direction==='inbound'&&verifiedInbound)?'Not called yet':null;}
export function processInbox(inbox:string|null|undefined){if(!inbox?.trim())throw new Error('No Gmail inbox mapped for this process');return inbox.trim();}
export const PROCESS_WHATSAPP_DEFAULTS={account_opening:'bank_account_confirm_am',funding:'sf_funding_request_acknowledged',energy:'',card_terminals:''} as const;
export const OFFSETS = [0, 1, 3, 5, 7, 10, 13, 16, 20, 24, 28, 32, 37] as const;
export const STAGES = ['Intro', 'Bump', 'Value', 'Value', 'Bump', 'Objection', 'Value', 'Objection', 'Urgency', 'Urgency', 'Value', 'Urgency', 'Breakup'] as const;
export const SMS_STEPS = [1, 3, 6, 9, 13] as const;
export type Channel = 'email' | 'whatsapp' | 'sms' | 'call_script';
export const CHANNEL_LABEL: Record<Channel, string> = { email: 'Email', whatsapp: 'WhatsApp', sms: 'SMS', call_script: 'Call' };
export const TIMES: Record<Channel, string> = { email: '09:00', call_script: '10:30', whatsapp: '12:30', sms: '16:30' };
export function hasSms(step: number) { return SMS_STEPS.some(s => s === step); }
export function sharedAttempts(step:number,completed=false){return completed?13:Math.max(0,Math.min(12,step-1));}
export function completedStep(statuses:{status:string;reserved?:boolean}[]){return statuses.length>0&&statuses.every(t=>['done','skipped','blocked'].includes(t.status)&&!(t.status==='blocked'&&t.reserved));}
export function catchUpStep(attempts:number){return Math.min(13,attempts+1);}
export function shouldStop(outcome: string | null, replied = false, stopped = false) {
  return replied || stopped || ['won', 'not_interested', 'wrong_number'].includes((outcome ?? '').toLowerCase().replaceAll(' ', '_'));
}
export function workingDue(start: string, offset: number, channel: Channel, holidays: readonly string[], windowStart = '09:00', windowEnd = '18:00') {
  let day = DateTime.fromISO(start, { zone: 'Europe/London' }).startOf('day').plus({ days: offset });
  if (!day.isValid || offset < 0) throw new Error('Invalid follow-up date.');
  let time = TIMES[channel];
  if (time < windowStart) time = windowStart;
  if (time >= windowEnd) { day = day.plus({ days: 1 }); time = windowStart; }
  while (day.weekday > 5 || holidays.includes(day.toISODate() ?? '')) day = day.plus({ days: 1 });
  const [hour = 9, minute = 0] = time.split(':').map(Number);
  const due = day.set({ hour, minute }).toUTC().toISO();
  if (!due) throw new Error('Invalid follow-up date.');
  return due;
}
export function insideWindow(now: string, holidays: readonly string[], start = '09:00', end = '18:00') {
  const d = DateTime.fromISO(now, { zone: 'Europe/London' });
  return d.isValid && d.weekday <= 5 && !holidays.includes(d.toISODate() ?? '') && d.toFormat('HH:mm') >= start && d.toFormat('HH:mm') < end;
}
export function taskKey(enrolment: string, step: number, channel: Channel) { return `${enrolment}:${step}:${channel}`; }
export function sendingPlan(enabled: boolean, tasks: { channel: Channel; status: string }[]) {
  return { tasks, sends: enabled ? tasks.filter(t => t.status === 'due' && t.channel !== 'call_script') : [] };
}
export function renderFollowUp(text: string, values: Record<string, string>) {
  return text.replace(/\{([a-z_]+)\}/g, (_, key: string) => values[key] ?? `{${key}}`);
}