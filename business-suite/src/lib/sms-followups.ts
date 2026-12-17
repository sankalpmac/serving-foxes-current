import { DateTime } from 'luxon';

export const SMS_SENDER = '+447700148597';
export const SMS_LIMIT = 5;
/** Day 0 is the day of the call; the first SMS goes straight away. */
export const SMS_DAYS = [0, 3, 7, 10, 13] as const;
const times = ['', '07:19', '07:19', '17:14', '17:14'];
export const SMS_COPY = [
  "Hi {name}, thanks for taking the time to chat today! Great learning more about {company}. Let me know if any questions come up—otherwise, I'll follow up with the next steps shortly. – {agent}",
  'Hi {name}, great speaking with you! I just sent the details we discussed over to your email. Take a look when you have a moment, and let me know your thoughts. – {agent}',
  'Hi {name}, thanks for the call earlier! As discussed, reply with a time that suits you to lock in our next chat. Looking forward to speaking again soon. – {agent}',
  "Hi {name}, it's {agent} from Serving Foxes. Sorry I missed you! I just left a quick voicemail regarding {company}. Feel free to text or call me back whenever you have a spare minute.",
  'Hi {name}, thanks for the quick call. Confirming our next step: a short catch-up about {company} this week. Speak soon! – {agent}',
] as const;

export function smsPhone(value: string | null) {
  let phone = (value ?? '').replace(/[^\d+]/g, '');
  if (phone.startsWith('00')) phone = '+' + phone.slice(2);
  if (/^07\d{9}$/.test(phone)) phone = '+44' + phone.slice(1);
  if (/^44\d{10}$/.test(phone)) phone = '+' + phone;
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) throw new Error('Add a mobile number with its country code.');
  return phone;
}
export function smsSequenceComplete(nextStep: number, sentCount = nextStep) {
  return nextStep >= SMS_LIMIT || sentCount >= SMS_LIMIT;
}
export function smsDueAt(start: string, step: number) {
  const day = SMS_DAYS[step];
  const time = times[step];
  const anchor = DateTime.fromISO(start, { zone: 'Europe/London' });
  if (day === undefined || time === undefined || !anchor.isValid) throw new Error('Choose a valid SMS start date.');
  if (!time) { const at = anchor.plus({ days: day }).toUTC().toISO(); if (!at) throw new Error('Invalid SMS time.'); return at; }
  const [hour, minute] = time.split(':').map(Number);
  const due = anchor.startOf('day').plus({ days: day }).set({ hour, minute }).toUTC().toISO();
  if (!due) throw new Error('Invalid SMS time.');
  return due;
}
export function smsMessages(values: { name: string; company: string; agent: string }) {
  const clean = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value.trim()]));
  if (Object.values(clean).some(v => !v || v.length > 100 || /[\r\n{}]/.test(v))) throw new Error('Enter customer, company and member names.');
  const first = (clean['name'] ?? '').split(/\s+/)[0] ?? '';
  return SMS_COPY.map(body => `${body.replaceAll('{name}', first).replaceAll('{company}', clean['company'] ?? '').replaceAll('{agent}', clean['agent'] ?? '').replace(/([^.!?])$/, '$1.')} Reply STOP to opt out.`);
}
export function smsRunCanSend(outcome: string | null, attempts: number, contactOpen: boolean, replied: boolean) {
  return (outcome === 'interested' || outcome === 'callback') && contactOpen && !replied;
}