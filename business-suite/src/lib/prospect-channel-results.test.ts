import { describe, expect, it } from 'vitest';
import { aiResult, APPROVAL_FOLLOW_UP_TEMPLATES, APPROVAL_NEXT_STEP, approvalWhatsAppMessage } from './prospect-channel-results';
describe('automatic channel results', () => {
  it('keeps a confident document or approval read', () => { expect(aiResult('email','awaiting_documents',0.9)).toBe('awaiting_documents'); expect(aiResult('sms','awaiting_approval',0.8)).toBe('awaiting_approval'); });
  it('falls back to Customer replied when unsure or unknown', () => { expect(aiResult('whatsapp','awaiting_documents',0.3)).toBe('replied'); expect(aiResult('email','approved',0.99)).toBe('replied'); });
  it('never sets call results', () => expect(aiResult('call_script','replied',1)).toBeNull());
});
import { callResultPlan } from './prospect-channel-results';
describe('approval follow-up', () => {
  it('uses the two exact approval email templates in order', () => expect(APPROVAL_FOLLOW_UP_TEMPLATES).toEqual(['Approval follow-up 1', 'Approval follow-up 2']));
  it('gives every channel the same two-day approval path', () => {
    expect(APPROVAL_NEXT_STEP).toContain('Approval follow-up 1');
    expect(APPROVAL_NEXT_STEP).toContain('after 2 days');
    expect(APPROVAL_NEXT_STEP).toContain('Approval follow-up 2');
  });
  it('personalises the WhatsApp approval update without unrelated service wording', () => {
    const message = approvalWhatsAppMessage('Jane Smith', 'Alex');
    expect(message).toContain('Hi Jane,');
    expect(message).toContain('update on the approval');
    expect(message).toContain('– Alex');
    expect(message).not.toContain('funding amount');
  });
});
describe('call results', () => {
  it('Not interested needs a note and no date', () => { const p = callResultPlan('not_interested'); expect(p.noteRequired).toBe(true); expect(p.needsDate).toBe(false); expect(p.outcome).toBe('not interested'); });
  it('Callback and Awaiting documents ask for a date and keep follow-ups', () => { expect(callResultPlan('callback')).toMatchObject({ needsDate: true, outcome: 'callback' }); expect(callResultPlan('awaiting_documents')).toMatchObject({ needsDate: true, outcome: 'interested' }); });
  it('Awaiting approval defaults to 2 days for the second approval email', () => expect(callResultPlan('awaiting_approval').defaultDays).toBe(2));
});
