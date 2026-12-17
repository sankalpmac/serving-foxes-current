import { classifyRules } from './inbound-classification';
import { stripQuoted } from './lead-email';

export type EmailReplyClass = 'positive' | 'amber' | 'negative' | 'bounce' | 'ignore';
export type EmailReplyInput = { from: string; subject: string; body: string; contentType?: string; autoSubmitted?: string };

/** A delivery report must be distinguished from a customer's ordinary refusal. */
export function screenEmailReply(input: EmailReplyInput): EmailReplyClass {
  const senderIsReport = /\b(mailer-daemon|postmaster)\b/i.test(input.from);
  const deliveryFailure = /delivery (?:status notification \(failure\)|failed|failure)|undeliver(?:able|ed)|address not found|recipient address rejected|message not delivered|returned mail/i.test(input.subject + '\n' + input.body);
  const failedDsn = /(?:^|\n)\s*(?:Action:\s*failed|Status:\s*5\.\d+\.\d+)/i.test(input.body);
  if (failedDsn || (senderIsReport && deliveryFailure) || (/report-type=delivery-status/i.test(input.contentType ?? '') && deliveryFailure)) return 'bounce';
  const text = stripQuoted(input.body);
  const rules = classifyRules(text);
  if (rules?.classification === 'negative') return 'negative';
  if ((input.autoSubmitted && input.autoSubmitted.toLowerCase() !== 'no') || /out of (?:the )?office|automatic reply|auto.?reply/i.test(input.subject)) return 'ignore';
  return rules?.classification ?? 'amber';
}

export function actionableEmailReply(classification: string) {
  return classification === 'positive' || classification === 'amber';
}

export function emailReplyOutcome(classification: string | null | undefined) {
  if (classification === 'bounce') return { type: 'email_bounce', status: 'Bounced' };
  if (classification === 'ignore') return { type: 'email_screening', status: 'Automatic response' };
  if (classification === 'negative') return { type: 'email_reply', status: 'Negative reply' };
  return { type: 'email_reply', status: 'Customer replied' };
}

export function bounceRecipient(body: string): string | null {
  const match = /(?:Final|Original)-Recipient:\s*rfc822;\s*([^\s<>;]+@[^\s<>;]+)/i.exec(body);
  const email = match?.[1]?.replace(/[.,]+$/, '').toLowerCase();
  return email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}