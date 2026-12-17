/** Result options per channel; shared by the follow-up chart and automatic reply reading. */
export type ResultOption = { value: string; label: string; next: string; ends?: boolean };
export type ResultChannel = 'call_script' | 'email' | 'whatsapp' | 'sms';

export const APPROVAL_FOLLOW_UP_TEMPLATES = ['Approval follow-up 1', 'Approval follow-up 2'] as const;
export const APPROVAL_NEXT_STEP = 'Send Approval follow-up 1 by email and an approval update by WhatsApp. If there is no reply after 2 days, send Approval follow-up 2.';

export function approvalWhatsAppMessage(customerName: string, memberName: string) {
  const firstName = customerName.trim().split(/\s+/)[0] || 'there';
  const sender = memberName.trim() || 'The Serving Foxes team';
  return `Hi ${firstName}, just following up on your Serving Foxes application. Could you please let me know whether you have an update on the approval? If you need anything else from us to help move things forward, please let me know. – ${sender}`;
}

export const RESULT_OPTIONS: Record<ResultChannel, ResultOption[]> = {
  call_script: [
    { value: 'no_answer', label: 'No answer', next: 'Try calling again and send a message on another channel' },
    { value: 'callback', label: 'Callback requested', next: 'Call back at the agreed time' },
    { value: 'interested', label: 'Interested', next: 'Send the service details and agree a call-back' },
    { value: 'awaiting_documents', label: 'Awaiting documents', next: 'Remind the prospect to send their documents' },
    { value: 'awaiting_approval', label: 'Awaiting approval', next: APPROVAL_NEXT_STEP },
    { value: 'approved', label: 'Approved', next: 'Confirm next steps and record the win', ends: true },
    { value: 'not_interested', label: 'Not interested', next: 'Close the conversation', ends: true },
  ],
  email: [
    { value: 'sent', label: 'Sent, no reply', next: 'Wait for a reply, then send the next email' },
    { value: 'replied', label: 'Customer replied', next: 'Reply and call the prospect' },
    { value: 'awaiting_documents', label: 'Awaiting documents', next: 'Send a reminder for the documents' },
    { value: 'awaiting_approval', label: 'Awaiting approval', next: APPROVAL_NEXT_STEP },
    { value: 'bounced', label: 'Bounced', next: 'Update the email address in contact details' },
  ],
  whatsapp: [
    { value: 'sent', label: 'Sent, no reply', next: 'Wait for a reply, then send the next message' },
    { value: 'replied', label: 'Customer replied', next: 'Reply within 24 hours and call the prospect' },
    { value: 'awaiting_documents', label: 'Awaiting documents', next: 'Send a reminder for the documents' },
    { value: 'awaiting_approval', label: 'Awaiting approval', next: APPROVAL_NEXT_STEP },
    { value: 'not_on_whatsapp', label: 'Not on WhatsApp', next: 'Use call, email or SMS instead', ends: true },
  ],
  sms: [
    { value: 'sent', label: 'Sent, no reply', next: 'Wait for a reply, then send the next SMS' },
    { value: 'replied', label: 'Customer replied', next: 'Reply and call the prospect' },
    { value: 'no_consent', label: 'No SMS consent', next: 'Record the customer’s SMS consent before sending', ends: true },
    { value: 'failed', label: 'Failed to deliver', next: 'Check the phone number in contact details' },
  ],
};

/** Results the AI may choose from a customer's reply (never sent/no reply, bounce, consent or delivery states). */
export const AI_RESULTS = ['replied', 'awaiting_documents', 'awaiting_approval'] as const;
export function aiResult(channel: ResultChannel, value: unknown, confidence: unknown) {
  if (channel === 'call_script') return null;
  if (typeof value !== 'string' || !(AI_RESULTS as readonly string[]).includes(value)) return 'replied';
  return typeof confidence === 'number' && confidence >= 0.6 ? value : 'replied';
}

/** What saving a call result does: the call outcome logged, whether a date/note is needed and what to send next. */
export function callResultPlan(result: string) {
  const dated = ['callback', 'interested', 'awaiting_documents', 'awaiting_approval', 'approved'];
  return {
    outcome: result === 'not_interested' ? 'not interested' : result === 'no_answer' ? 'no answer' : result === 'callback' ? 'callback' : 'interested',
    needsDate: dated.includes(result),
    noteRequired: result === 'not_interested',
    defaultDays: result === 'awaiting_approval' ? 2 : 1,
    dateLabel: result === 'callback' ? 'Call-back date and time' : 'Next follow-up date and time',
    sendHint: result === 'awaiting_approval' ? `Next: ${APPROVAL_NEXT_STEP}`
      : result === 'approved' ? 'Next: send the follow-up email from the Email button.' : null,
  };
}
