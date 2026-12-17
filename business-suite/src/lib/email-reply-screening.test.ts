import { describe, expect, it } from 'vitest';
import { actionableEmailReply, bounceRecipient, screenEmailReply, emailReplyOutcome } from './email-reply-screening';

const reply = (body: string) => ({ from: 'Sam <sam@example.test>', subject: 'Re: Funding', body });
describe('automated email reply screening', () => {
  it('stops a negative reply even when it also says yes', () => expect(screenEmailReply(reply('Yes, but I am not interested.'))).toBe('negative'));
  it('exposes a positive reply', () => expect(actionableEmailReply(screenEmailReply(reply('Yes, please call me.')))).toBe(true));
  it('exposes uncertainty as amber', () => expect(screenEmailReply(reply('Could you explain the options?'))).toBe('amber'));
  it('defaults unfamiliar customer wording to amber', () => expect(screenEmailReply(reply('We are considering our next move.'))).toBe('amber'));
  it('ignores refusal words in the quoted original', () => expect(screenEmailReply(reply('Yes, tell me more.\nOn Monday Sam wrote:\nNot interested'))).toBe('positive'));
  it('stops a failed delivery report, not an out-of-office reply', () => {
    expect(screenEmailReply({ from: 'MAILER-DAEMON@example.test', subject: 'Delivery Status Notification (Failure)', body: 'Action: failed\nStatus: 5.1.1' })).toBe('bounce');
    expect(screenEmailReply({ ...reply('I am on annual leave'), subject: 'Automatic reply', autoSubmitted: 'auto-replied' })).toBe('ignore');
  });
  it('does not mislabel a customer discussing a bounce as a delivery failure', () => expect(screenEmailReply(reply('Our message bounced earlier; can you help?'))).toBe('amber'));
  it('does not reveal negative, bounce or ignored replies', () => { for (const type of ['negative', 'bounce', 'ignore']) expect(actionableEmailReply(type)).toBe(false); });
  it('matches a separate delivery report by its explicit final recipient only', () => {
    expect(bounceRecipient('Final-Recipient: rfc822; sam@example.test\nAction: failed')).toBe('sam@example.test');
    expect(bounceRecipient('Please contact support@example.test')).toBeNull();
  });
  it('records a failed delivery as bounce rather than a customer reply', () => {
    const classification = screenEmailReply({from:'MAILER-DAEMON@example.test',subject:'Delivery Status Notification (Failure)',body:'Action: failed\nStatus: 5.1.1'});
    expect(classification).toBe('bounce');
    expect(emailReplyOutcome(classification).type).toBe('email_bounce');
    expect(actionableEmailReply(classification)).toBe(false);
    expect(emailReplyOutcome('positive').type).toBe('email_reply');
    expect(emailReplyOutcome('ignore').type).toBe('email_screening');
  });
});