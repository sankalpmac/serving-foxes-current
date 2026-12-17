import { describe, expect, it } from 'vitest';
import { classifyDirectorReply, dailyCap, directorCanSend, directorStopReason, noReplyExpired, realCompanyNumber, ukMobile, directorFunnel } from './director-confirm';
import { resolveWhatsAppSender, checkConnectedSender } from './whatsapp-sender';
const outbound={id:'out',purpose:'outbound',active:true,is_default:true,phone_number_id:null};
const inbound={id:'in',purpose:'inbound',active:true,is_default:false,phone_number_id:'777'};
const offline={...inbound,active:false,phone_number_id:null};
describe('director confirmation uses the inbound number only for its own template', () => {
  it('allows the director template for a Warm Flow lead', () => {
    const r=resolveWhatsAppSender([outbound,inbound],{use:'director_confirm',leadDirection:'outbound',warmFlow:true,templateName:'sf_director_confirm',directorTemplate:'sf_director_confirm'});
    expect(r.ok&&r.number.id).toBe('in');
    expect(checkConnectedSender([outbound,inbound],inbound,'777','outbound',true)).toBeNull();
  });
  it('refuses any other template, non-Warm Flow leads and every other outbound step', () => {
    expect(resolveWhatsAppSender([outbound,inbound],{use:'director_confirm',leadDirection:'outbound',warmFlow:true,templateName:'sf_final_message',directorTemplate:'sf_director_confirm'}).ok).toBe(false);
    expect(resolveWhatsAppSender([outbound,inbound],{use:'director_confirm',leadDirection:'outbound',warmFlow:false,templateName:'sf_director_confirm',directorTemplate:'sf_director_confirm'}).ok).toBe(false);
    const step=resolveWhatsAppSender([outbound,inbound],{use:'lead',leadDirection:'outbound',warmFlow:true,continueOnInbound:true});expect(step.ok&&step.number.id).toBe('out');
    expect(checkConnectedSender([outbound,inbound],inbound,'777','outbound',false)).toMatch(/Refused/);
  });
  it('is blocked while the inbound number is unconnected', () => {
    expect(resolveWhatsAppSender([outbound,offline],{use:'director_confirm',leadDirection:'outbound',warmFlow:true,templateName:'t',directorTemplate:'t'}).ok).toBe(false);
  });
});
describe('director replies', () => {
  it('Yes converts, No stays outbound, other needs a person', () => {
    expect(classifyDirectorReply("Yes, I'm a director")).toBe('yes');
    expect(classifyDirectorReply('yes i am')).toBe('yes');
    expect(classifyDirectorReply('No')).toBe('no');
    expect(classifyDirectorReply("I'm not a director, wrong person")).toBe('no');
    expect(classifyDirectorReply('Who is this?')).toBe('other');
  });
  it('opt-out wording always wins and stops all channels', () => {
    expect(classifyDirectorReply('Yes but stop messaging me')).toBe('optout');
    expect(classifyDirectorReply('Please remove me')).toBe('optout');
    expect(classifyDirectorReply("don't message me again")).toBe('optout');
    expect(classifyDirectorReply('UNSUBSCRIBE')).toBe('optout');
  });
  it('no reply is recorded only after the wait', () => {
    const sent='2026-11-16T10:00:00Z';
    expect(noReplyExpired(sent,3,Date.parse('2026-11-19T09:59:00Z'))).toBe(false);
    expect(noReplyExpired(sent,3,Date.parse('2026-11-19T10:00:00Z'))).toBe(true);
  });
});
describe('sending controls', () => {
  const base={enabled:true,numberConnected:true,approved:true,stopReason:null,sentToday:0,cap:50};
  it('nothing runs while switched off or the number is unconnected or the template is unapproved', () => {
    expect(directorCanSend({...base,enabled:false})).toBe('Switched off');
    expect(directorCanSend({...base,numberConnected:false})).toBe('Inbound WhatsApp number not connected');
    expect(directorCanSend({...base,approved:false})).toBe('WhatsApp template not approved yet');
    expect(directorCanSend(base)).toBeNull();
  });
  it('daily cap and ramp-up are enforced', () => {
    const s={start_cap:10,ramp_step:5,max_cap:50,ramp_started_on:'2026-11-19'};
    expect(dailyCap(s,'2026-11-19')).toBe(10);expect(dailyCap(s,'2026-11-21')).toBe(20);expect(dailyCap(s,'2026-12-30')).toBe(50);
    expect(directorCanSend({...base,sentToday:10,cap:10})).toBe('Daily limit reached');
  });
  it('stops automatically when paused, low quality or repeated errors', () => {
    expect(directorStopReason({paused:true,quality:'GREEN',errorStreak:0,errorLimit:3})).toMatch(/paused/);
    expect(directorStopReason({paused:false,quality:'RED',errorStreak:0,errorLimit:3})).toMatch(/quality/);
    expect(directorStopReason({paused:false,quality:'GREEN',errorStreak:3,errorLimit:3})).toMatch(/errors/);
    expect(directorStopReason({paused:false,quality:'GREEN',errorStreak:2,errorLimit:3})).toBeNull();
  });
  it('only valid UK mobiles and real company numbers (never MANUAL ids)', () => {
    expect(ukMobile('07700 900123')).toBe('447700900123');expect(ukMobile('020 7946 0000')).toBeNull();
    expect(realCompanyNumber('MANUAL-123')).toBeNull();expect(realCompanyNumber('12345678')).toBe('12345678');expect(realCompanyNumber('SC123456')).toBe('SC123456');
  });
  it('funnel counts outcomes and not-on-WhatsApp stays separate from conversion', () => {
    const f=directorFunnel([{state:'confirmed',sent_at:'x',delivered_at:'x',read_at:'x',converted_at:'x',lead_id:'a'},{state:'not_on_whatsapp',sent_at:null,delivered_at:null,read_at:null,converted_at:null,lead_id:'b'},{state:'no_reply',sent_at:'x',delivered_at:'x',read_at:null,converted_at:null,lead_id:'c'}],[{lead_id:'a',received_at:'2026-11-19T10:00:00Z',first_call_at:'2026-11-19T10:04:00Z'}]);
    expect(f).toMatchObject({sent:2,delivered:2,read:1,confirmed:1,converted:1,notOnWhatsApp:1,noReply:1,medianMinutes:4});
  });
});
import { directorTemplateParameters, firstNameFromCompaniesHouse } from './director-confirm';
describe('sf_warm_flow_director_confirm wording', () => {
  const body="Hi {{1}}, this is {{2}} from Serving Foxes. Congratulations on your new company, {{3}}! You are the director, right? Please tap Yes or No below.";
  const v={first:'Sarah',sender:'our new business accounts team',agent:'James',company:'Greenfield Consulting Ltd',companyNumber:'MANUAL-12'};
  it('fills first name, sender and company with no company number check', () => {
    expect(directorTemplateParameters(body,v)).toEqual(['Sarah','our new business accounts team','Greenfield Consulting Ltd']);
  });
  it('keeps the company-number check for bank_account_confirm_am', () => {
    const bank='Hi {{1}}, this is {{2}} ... {{3}} (company number {{4}})';
    expect(directorTemplateParameters(bank,v)).toMatch(/company number/);
    expect(directorTemplateParameters(bank,{...v,companyNumber:'12345678'})).toEqual(['Sarah','James','Greenfield Consulting Ltd','12345678']);
  });
  it('reads the first name from Companies House format', () => {
    expect(firstNameFromCompaniesHouse('SMITH, Sarah Jane')).toBe('Sarah');expect(firstNameFromCompaniesHouse('')).toBeNull();
  });
  it('the three buttons map to yes, no and opt-out', () => {
    expect(classifyDirectorReply("Yes, I'm a director")).toBe('yes');expect(classifyDirectorReply('No')).toBe('no');expect(classifyDirectorReply('Stop messages')).toBe('optout');
  });
});
import { yesDeliveryAction, concernBlockReason, concernButtonsError, concernByRules, concernFromButtonId, concernPayload, concernRouting, customerWindowOpen, holdExpired, CONCERN_BUTTON_IDS } from './director-confirm';
describe('Warm Flow concern question', () => {
  const ok={enabled:true,active:true,numberConnected:true,paused:false,contactOpen:true,windowOpen:true,alreadySent:false,reply:'yes' as const};
  it('is sent once, only after Yes', () => {
    expect(concernBlockReason(ok)).toBeNull();
    expect(concernBlockReason({...ok,alreadySent:true})).toBe('Already sent');
    expect(concernBlockReason({...ok,reply:'no'})).toBe('Only sent after Yes');
    expect(concernBlockReason({...ok,reply:'optout'})).toBe('Only sent after Yes');
  });
  it('is not sent with the switch off, number unconnected, paused, opted out or window closed', () => {
    expect(concernBlockReason({...ok,active:false})).toBe('Message not active');
    expect(concernBlockReason({...ok,enabled:false})).toBe('Switched off');
    expect(concernBlockReason({...ok,numberConnected:false})).toBe('Inbound WhatsApp number not connected');
    expect(concernBlockReason({...ok,paused:true})).toBe('WhatsApp account paused');
    expect(concernBlockReason({...ok,contactOpen:false})).toBe('Contact stopped or opted out');
    expect(concernBlockReason({...ok,windowOpen:false})).toBe('24-hour window closed');
    const now=Date.parse('2026-11-20T12:00:00Z');
    expect(customerWindowOpen('2026-11-19T13:00:00Z',now)).toBe(true);expect(customerWindowOpen('2026-11-19T11:00:00Z',now)).toBe(false);
  });
  it('button titles must be 20 characters or fewer', () => {
    expect(concernButtonsError(['Energy bills','Bank & payments','Funding'])).toBeNull();
    expect(concernButtonsError(['Energy bills and gas!','Bank & payments','Funding'])).toMatch(/longer than 20/);
    expect(concernButtonsError(['Energy','','Funding'])).toMatch(/empty/);
  });
  it('payload is three reply buttons with fixed ids', () => {
    const p=concernPayload('447700900000','Body',[{id:'concern_energy',title:'Energy bills'},{id:'concern_bank',title:'Bank & payments'},{id:'concern_funding',title:'Funding'}]);
    expect(p.type).toBe('interactive');expect(p.interactive.action.buttons.map(b=>b.reply.id)).toEqual(['concern_energy','concern_bank','concern_funding']);
  });
  it('each button sets the right process', () => {
    expect(concernFromButtonId(CONCERN_BUTTON_IDS.energy)).toBe('energy');
    expect(concernFromButtonId('concern_bank')).toBe('account_opening');
    expect(concernFromButtonId('concern_funding')).toBe('funding');
    expect(concernFromButtonId('other')).toBeNull();
  });
  it('typed answers: keywords first, opt-out wins, unclear goes to AI/default', () => {
    expect(concernByRules('our electric bill is huge')).toBe('energy');
    expect(concernByRules('need a card terminal')).toBe('account_opening');
    expect(concernByRules('looking to borrow 20k')).toBe('funding');
    expect(concernByRules('funding please, but stop messaging me')).toBe('optout');
    expect(concernByRules('not sure yet')).toBeNull();
    expect(concernByRules('gas bill and a loan')).toBeNull();
  });
  it('routes to the chosen pool: distribute when held, reroute if not called, keep if called', () => {
    expect(concernRouting({routing_state:'pending',first_call_at:null,process:'account_opening'},'energy')).toBe('distribute');
    expect(concernRouting({routing_state:'assigned',first_call_at:null,process:'account_opening'},'funding')).toBe('reroute');
    expect(concernRouting({routing_state:'assigned',first_call_at:null,process:'energy'},'energy')).toBe('same');
    expect(concernRouting({routing_state:'called',first_call_at:'2026-11-20T10:00:00Z',process:'account_opening'},'energy')).toBe('keep');
  });
  it('the 180-second wait releases to callers only once it runs out', () => {
    const now=Date.parse('2026-11-20T12:03:00Z');
    expect(holdExpired('2026-11-20T12:03:01Z',now)).toBe(false);expect(holdExpired('2026-11-20T12:02:59Z',now)).toBe(true);
  });
  it('inbound number sends the concern question only after a confirmed Yes on a Warm Flow lead', () => {
    const nums=[{id:'in',purpose:'inbound',active:true,is_default:false,phone_number_id:'751'},{id:'out',purpose:'outbound',active:true,is_default:true,phone_number_id:'142'}];
    expect(resolveWhatsAppSender(nums,{use:'director_concern',warmFlow:true,directorConfirmed:true})).toMatchObject({ok:true,inbound:true});
    expect(resolveWhatsAppSender(nums,{use:'director_concern',warmFlow:true,directorConfirmed:false}).ok).toBe(false);
    expect(resolveWhatsAppSender([{...nums[0]!,phone_number_id:null},nums[1]!],{use:'director_concern',warmFlow:true,directorConfirmed:true})).toEqual({ok:false,reason:'Inbound WhatsApp number not connected'});
  });
});

describe('duplicate "Yes" webhook delivery', () => {
  it('sends the concern question only once', () => {
    // In-memory model of the two guards: seen message ids and the one-time reservation on the confirmation.
    const seen=new Set<string>();let concernState:string|null=null;let sends=0;
    const deliver=(messageId:string)=>{const messageSeen=seen.has(messageId);seen.add(messageId);if(yesDeliveryAction({messageSeen,concernState})==='send'){concernState='sending';sends++;}};
    deliver('wamid.1');deliver('wamid.1');deliver('wamid.2');
    expect(sends).toBe(1);
  });
  it('a retry after an unfinished first attempt may still send', () => {
    expect(yesDeliveryAction({messageSeen:false,concernState:null})).toBe('send');
    expect(yesDeliveryAction({messageSeen:false,concernState:'sent'})).toBe('skip');
    expect(yesDeliveryAction({messageSeen:true,concernState:null})).toBe('skip');
  });
});
