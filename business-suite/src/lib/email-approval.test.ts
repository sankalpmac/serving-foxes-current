import { describe, expect, it } from 'vitest';
import { approvalNote, needsEmailApproval, reviewedEmail } from './email-approval';

describe('edited lead email approval', () => {
  it('holds custom emails from non-approvers', () => expect(needsEmailApproval({ custom: { subject: 'Funding', body: 'Hello Jane' } }, false)).toBe(true));
  it('holds edited drafts from non-approvers', () => expect(needsEmailApproval({ draft: { subject: 'Funding', body: 'Hello Jane' } }, false)).toBe(true));
  it('holds supplied values from non-approvers', () => expect(needsEmailApproval({ values: { name: 'Jane' } }, false)).toBe(true));
  it('sends approvers own edits directly', () => expect(needsEmailApproval({ custom: {}, draft: {}, values: {} }, true)).toBe(false));
  it('sends unedited saved templates directly', () => expect(needsEmailApproval({ custom: null, draft: null, values: null }, false)).toBe(false));
  it('reject accepts an omitted or empty note', () => { expect(approvalNote()).toBeNull(); expect(approvalNote('')).toBeNull(); expect(approvalNote('  ')).toBeNull(); });
  it('reject accepts short notes without a minimum length', () => { expect(approvalNote(' no ')).toBe('no'); expect(approvalNote(' x ')).toBe('x'); });
});

describe('approver wording changes',()=>{
  const original={subject:'Member subject',body:'Member message',review_note:null};
  it('sends final edits and preserves both original fields',()=>{
    const result=reviewedEmail(original,{subject:'Final subject',body:'Final message'},'Alex');
    expect(result.subject).toBe('Final subject');expect(result.body).toBe('Final message');
    expect(result.reviewNote).toBe('Edited by Alex. Original subject: Member subject\nOriginal body: Member message');
    expect(result.notification).toContain('approved with changes by Alex');
    expect(result.notification).toContain('Subject changed from "Member subject" to "Final subject".');
    expect(result.notification).toContain('Member message\nTo:\nFinal message');
  });
  it('supports subject-only edits and retains original body',()=>{expect(reviewedEmail(original,{subject:'Final subject'},'Alex')).toMatchObject({subject:'Final subject',body:'Member message'});});
  it('supports body-only edits and retains original subject',()=>{expect(reviewedEmail(original,{body:'Final message'},'Alex')).toMatchObject({subject:'Member subject',body:'Final message'});});
  it('unchanged approvals do not create an edited note',()=>{expect(reviewedEmail(original,{},'Alex')).toMatchObject({subject:original.subject,body:original.body,reviewNote:null,notification:'Approved by Alex.'});});
  it('rejects empty subject, empty message and injected headers',()=>{
    expect(()=>reviewedEmail(original,{subject:''},'Alex')).toThrow();
    expect(()=>reviewedEmail(original,{body:' '},'Alex')).toThrow();
    expect(()=>reviewedEmail(original,{subject:'Hello\r\nBcc: evil@example.com'},'Alex')).toThrow();
  });
});