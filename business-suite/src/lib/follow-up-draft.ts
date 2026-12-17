import { parseCustomEmail } from './lead-email';
import type { Channel } from './follow-up-engine';

export type FollowUpDraft = { subject: string; body: string };
export function editableFollowUp(channel: Channel, saved: FollowUpDraft, draft?: FollowUpDraft): FollowUpDraft {
  if (!draft) return saved;
  if (channel==='whatsapp' || channel==='call_script') throw new Error('Use the approved message for this channel.');
  return parseCustomEmail(channel==='sms'?'SMS':draft.subject,draft.body);
}