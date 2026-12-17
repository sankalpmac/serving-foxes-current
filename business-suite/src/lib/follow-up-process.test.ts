import { describe,expect,it } from 'vitest';
import { canonicalProcess,enrolmentSkip,INBOUND_OFFSETS,processInbox,PROCESS_WHATSAPP_DEFAULTS,SMS_STEPS } from './follow-up-engine';
describe('Follow-up process and inbound rules',()=>{
 it('requires a chosen process even for a called prospect',()=>expect(enrolmentSkip(null,'outbound',true,false)).toBe('Choose a process before enrolment'));
 it('allows verified inbound without a call but refuses uncalled outbound',()=>{expect(enrolmentSkip('funding','inbound',false,true)).toBeNull();expect(enrolmentSkip('funding','outbound',false,true)).toBe('Not called yet');expect(enrolmentSkip('funding','inbound',false,false)).toBe('Not called yet');});
 it('reads old Bank Account values as Account opening',()=>expect(canonicalProcess('bank_account')).toBe('account_opening'));
 it('isolates account-opening and funding WhatsApp templates',()=>{expect(PROCESS_WHATSAPP_DEFAULTS.account_opening).toBe('bank_account_confirm_am');expect(PROCESS_WHATSAPP_DEFAULTS.funding).toBe('sf_funding_request_acknowledged');expect(PROCESS_WHATSAPP_DEFAULTS.account_opening).not.toBe(PROCESS_WHATSAPP_DEFAULTS.funding);});
 it('never falls back to Funding when a process inbox is missing',()=>{expect(()=>processInbox('')).toThrow('No Gmail inbox mapped for this process');expect(processInbox('energy@example.test')).toBe('energy@example.test');});
 it('uses the requested thirteen inbound offsets and only five SMS slots',()=>{expect(INBOUND_OFFSETS).toEqual([0,0,1,2,4,6,9,13,18,24,30,36,42]);expect(SMS_STEPS).toEqual([1,3,6,9,13]);});
});