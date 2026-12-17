import { actionableEmailReply } from './email-reply-screening';

export type ProspectReplyChannel = 'email' | 'sms' | 'whatsapp';

export type ProspectReply = {
  id: string;
  leadId: string;
  channel: ProspectReplyChannel;
  body: string;
  at: string;
  from: string | null;
  subject: string | null;
  leadName: string;
  company: string | null;
};

export type ProspectReplyGroup = {
  leadId: string;
  leadName: string;
  company: string | null;
  replies: ProspectReply[];
};

export function isCustomerEmailReply(classification: string | null) {
  return actionableEmailReply(classification ?? 'amber');
}

export function groupProspectReplies(replies: ProspectReply[]): ProspectReplyGroup[] {
  const groups = new Map<string, ProspectReplyGroup>();
  const ordered = [...replies].sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || b.id.localeCompare(a.id));

  for (const reply of ordered) {
    let group = groups.get(reply.leadId);
    if (!group) {
      group = { leadId: reply.leadId, leadName: reply.leadName, company: reply.company, replies: [] };
      groups.set(reply.leadId, group);
    }
    group.replies.push(reply);
  }

  return [...groups.values()];
}

export function replyPreview(body: string, maximum = 180) {
  const text = body.replace(/\s+/g, ' ').trim();
  if (!text) return 'Reply received without message text.';
  return text.length > maximum ? `${text.slice(0, maximum).trimEnd()}…` : text;
}
