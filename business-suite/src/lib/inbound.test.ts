import { describe, expect, it } from 'vitest';
import { createHmac } from 'node:crypto';
import { classifyRules, resolveClassification, visibleReply } from './inbound-classification';
import { chooseFirstTemplate, fillParameters, notOnWhatsApp, numberForPhoneId, pickCaller, slaExpired, whatsappOptIn } from './inbound';
import { explicitMetaConsent, fillMissing, metaContact, normalizeUKPhone } from './meta-leads';
import { validMetaSignature } from './meta-signature.server';

describe('lemlist reply classification',()=>{
 it('ambiguous need-help reply is amber',()=>expect(classifyRules("I tried earlier, I'm not sure, I need it, how do I get it, help me, will appreciate it")?.classification).toBe('amber'));
 it('remove me is negative',()=>expect(classifyRules('no thanks, remove me from your list')?.classification).toBe('negative'));
 it("don't send is negative",()=>expect(classifyRules("please don't send me any more emails")?.classification).toBe('negative'));
 it('opt-out beats positive words',()=>expect(classifyRules('Thanks, sounds great and interested, but please unsubscribe me')?.classification).toBe('negative'));
 it('out-of-office is ignore',()=>expect(classifyRules('Automatic reply: I am out of the office until Monday')?.classification).toBe('ignore'));
 it('clear interest is positive',()=>expect(classifyRules('Yes, interested, please call me')?.classification).toBe('positive'));
 it('undecided with failed or low-confidence AI becomes amber',()=>{expect(resolveClassification('Ok',null).classification).toBe('amber');expect(resolveClassification('Ok',{classification:'positive',confidence:.4}).classification).toBe('amber');});
 it('AI cannot override an opt-out phrase',()=>expect(resolveClassification('stop emailing',{classification:'positive',confidence:.99}).classification).toBe('negative'));
 it('negative and ignored replies are never shown',()=>{expect(visibleReply('negative')).toBe(false);expect(visibleReply('ignore')).toBe(false);expect(visibleReply('amber',true)).toBe(false);expect(visibleReply('positive')).toBe(true);});
});
describe('first WhatsApp',()=>{
 const t=[{variant:'default',template_name:'fund_hi',language:'en_GB',parameters:['{first_name}']},{variant:'amount',template_name:'fund_amount',language:'en_GB',parameters:['{first_name}','{amount}']}];
 it('selects the amount variant from form answers',()=>expect(chooseFirstTemplate(t,{funding_amount:'£50,000'})?.template_name).toBe('fund_amount'));
 it('uses default otherwise and blocks when none configured',()=>{expect(chooseFirstTemplate(t,{})?.template_name).toBe('fund_hi');expect(chooseFirstTemplate([],{})).toBeNull();});
 it('missing parameter values block the template',()=>expect(fillParameters(['{amount}'],{amount:''})).toBeNull());
 it('no WhatsApp without opt-in',()=>{expect(whatsappOptIn('meta_ads',{whatsapp_consent_field:null,disclaimer_covers_whatsapp:false},{})).toBe(false);expect(whatsappOptIn('meta_ads',{whatsapp_consent_field:'wa_ok'},{wa_ok:'Yes'})).toBe(true);expect(whatsappOptIn('meta_ads',{disclaimer_covers_whatsapp:true},{})).toBe(true);expect(whatsappOptIn('lemlist_reply',{replies_allow_whatsapp:false},{})).toBe(false);expect(whatsappOptIn('lemlist_reply',null,{})).toBe(false);});
 it('recognises Not on WhatsApp but not other failures',()=>{expect(notOnWhatsApp('WhatsApp [400]: {"error":{"code":131026}}')).toBe(true);expect(notOnWhatsApp('WhatsApp [500]: timeout')).toBe(false);});
 it('routes webhook events by phone_number_id',()=>{expect(numberForPhoneId([{id:'x',phone_number_id:'111'}],'111')).toBe('x');expect(numberForPhoneId([{id:'x',phone_number_id:'111'}],'999')).toBeNull();});
});
describe('live caller routing',()=>{
 const c=(id:string,o:Partial<{live:boolean;inProcess:boolean;role:string;open:number}>={})=>({id,live:true,inProcess:true,role:'member',open:0,...o});
 it('only live callers in the process, excluding HR, under cap, least loaded',()=>{expect(pickCaller([c('a',{live:false}),c('b',{inProcess:false}),c('h',{role:'hr_consultant'}),c('d',{open:15}),c('e',{open:3}),c('f',{open:1})],15,null)).toBe('f');});
 it('none live means waiting for a caller',()=>expect(pickCaller([c('a',{live:false})],15,null)).toBeNull());
 it('SLA reassignment excludes the previous caller and fires after 10 minutes',()=>{expect(pickCaller([c('a'),c('b',{open:2})],15,null,'a')).toBe('b');expect(slaExpired(new Date(Date.now()-11*60000).toISOString(),null,10)).toBe(true);expect(slaExpired(new Date(Date.now()-5*60000).toISOString(),null,10)).toBe(false);});
});
describe('Meta leads',()=>{
 const secret='s3cret';const raw='{"object":"page"}';const sig='sha256='+createHmac('sha256',secret).update(raw).digest('hex');
 it('verifies signatures: valid, invalid, missing',()=>{expect(validMetaSignature(raw,sig,secret)).toBe(true);expect(validMetaSignature(raw,'sha256='+'0'.repeat(64),secret)).toBe(false);expect(validMetaSignature(raw,null,secret)).toBe(false);});
 it('normalises UK phones and merges without blank overwrites',()=>{expect(normalizeUKPhone('07733 824096')).toBe('+447733824096');expect(fillMissing({full_name:'Real',company:null},{full_name:'',company:'New Ltd'})).toEqual({company:'New Ltd'});});
 it('records SMS consent only from an explicit form field',()=>{const d={id:'1',form_id:'F',field_data:[{name:'sms_ok',values:['Yes']}]};expect(explicitMetaConsent(d,null,null)).toBeNull();expect(explicitMetaConsent(d,'sms_ok','I agree to texts')?.note).toContain('I agree to texts');expect(explicitMetaConsent({...d,field_data:[]},'sms_ok','x')).toBeNull();});
 it('extracts contact details',()=>expect(metaContact({id:'9',field_data:[{name:'full_name',values:['A B']},{name:'email',values:['A@X.CO']}]})).toMatchObject({name:'A B',email:'a@x.co',external_id:'9'}));
});
describe("negative lemlist reply has no CMS effect", () => {
  it("every lemlist_replies trigger skips negative replies and no silent-stop trigger exists", async () => {
    const fs = await import("node:fs");
    const sql = fs.readFileSync("drizzle/migrations/0116_negative_reply_no_effect.sql", "utf8");
    for (const t of ["follow_up_lemlist_inbound", "follow_up_lemlist_reply", "lemlist_detect_opt_out"]) {
      expect(sql).toMatch(new RegExp(`CREATE TRIGGER ${t}[^;]*IS DISTINCT FROM 'negative'`));
    }
    expect(fs.readFileSync("drizzle/migrations/0115_remove_negative_reply_stop.sql", "utf8")).toMatch(/DROP TRIGGER IF EXISTS inbound_reply_safety/);
  });
});

import { resolveWhatsAppSender, checkConnectedSender, INBOUND_NOT_CONNECTED } from './whatsapp-sender';
describe('inbound-only WhatsApp number', () => {
  const outbound={id:'out',purpose:'outbound',active:true,is_default:true,phone_number_id:null};
  const offline={id:'in',purpose:'inbound',active:false,is_default:false,phone_number_id:null};
  const online={...offline,active:true,phone_number_id:'777'};
  it('an outbound lead never resolves to the inbound number', () => {
    for(const use of ['lead','outbound_only'] as const){const r=resolveWhatsAppSender([outbound,online],{use,leadDirection:'outbound',continueOnInbound:true});expect(r.ok&&r.number.id).toBe('out');}
    expect(resolveWhatsAppSender([outbound,online],{use:'inbound_first',leadDirection:'outbound'}).ok).toBe(false);
    expect(checkConnectedSender([outbound,online],online,'777','outbound')).toMatch(/Refused/);
  });
  it('tests, bulk and sequences always use the outbound number', () => {
    const r=resolveWhatsAppSender([outbound,online],{use:'outbound_only',leadDirection:'inbound',continueOnInbound:true});expect(r.ok&&r.number.id).toBe('out');
  });
  it('refuses outbound sends if the connection is actually the inbound number', () => {
    expect(checkConnectedSender([outbound,online],outbound,'777','outbound')).toMatch(/Refused/);
  });
  it('first inbound message uses the inbound number when connected', () => {
    const r=resolveWhatsAppSender([outbound,online],{use:'inbound_first',leadDirection:'inbound'});expect(r.ok&&r.number.id).toBe('in');
    expect(checkConnectedSender([outbound,online],online,'777','inbound')).toBeNull();
  });
  it('first inbound message is blocked, not rerouted, when the inbound number is not connected', () => {
    expect(resolveWhatsAppSender([outbound,offline],{use:'inbound_first',leadDirection:'inbound'})).toEqual({ok:false,reason:INBOUND_NOT_CONNECTED});
    expect(checkConnectedSender([outbound,online],online,'1420032671194414','inbound')).toBe(INBOUND_NOT_CONNECTED);
  });
  it('inbound follow-ups stay on the outbound number unless the lead switch is on', () => {
    const off=resolveWhatsAppSender([outbound,online],{use:'lead',leadDirection:'inbound',continueOnInbound:false});expect(off.ok&&off.number.id).toBe('out');
    const on=resolveWhatsAppSender([outbound,online],{use:'lead',leadDirection:'inbound',continueOnInbound:true});expect(on.ok&&on.number.id).toBe('in');
  });
  it('replies on the inbound number are matched by phone_number_id', () => {
    expect(numberForPhoneId([{id:'out',phone_number_id:'1420032671194414'},{id:'in',phone_number_id:'777'}],'777')).toBe('in');
    expect(numberForPhoneId([{id:'in',phone_number_id:null}],'777')).toBeNull();
  });
});
import { ukLandline } from './whatsapp';
describe('ukLandline',()=>{it('blocks UK landlines but not mobiles',()=>{expect(ukLandline('441615472679')).toBe(true);expect(ukLandline('442083993851')).toBe(true);expect(ukLandline('447508484445')).toBe(false);expect(ukLandline('15551234567')).toBe(false);});});
