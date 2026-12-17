import { expect, it } from 'vitest';
import { editableFollowUp } from './follow-up-draft';
const saved={subject:'Hello',body:'Saved message'};
it('uses the edited email as the snapshot input',()=>expect(editableFollowUp('email',saved,{subject:' Edited subject ',body:' Edited message '})).toEqual({subject:'Edited subject',body:'Edited message'}));
it('allows an edited SMS but preserves nonempty validation',()=>{expect(editableFollowUp('sms',saved,{subject:'',body:'Short text'}).body).toBe('Short text');expect(()=>editableFollowUp('sms',saved,{subject:'',body:' '})).toThrow();});
it('refuses unapproved WhatsApp body edits',()=>expect(()=>editableFollowUp('whatsapp',saved,{subject:'',body:'Edited'})).toThrow());
it('refuses injected email headers',()=>expect(()=>editableFollowUp('email',saved,{subject:'Hello\r\nBcc: other@example.com',body:'Edited'})).toThrow());
it('keeps the saved message when no edits are supplied',()=>expect(editableFollowUp('email',saved)).toEqual(saved));