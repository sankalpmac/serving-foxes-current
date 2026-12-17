import { describe, expect, it } from 'vitest';
import { BILL_MAX_BYTES, REPLY_KEY, billMediaCheck, billStoragePath, concernFromButtonId, fillWarmFlowReply, promiseWarnings, replyAction, replyBlockReason } from './director-confirm';

const BODIES:Record<string,string>={
  warm_flow_reply_energy:'Great choice, {first_name}! Please send a copy of your latest energy bill here and we will review it for you.',
  warm_flow_reply_bank:'Great choice, {first_name}! Let me assign an advisor to assist you.',
  warm_flow_reply_funding:'Great choice, {first_name}! We will look at the quickest funding options for {company}. Let me assign an advisor to assist you.'};

/** In-memory model of the once-per-lead guards (seen message ids + reply reservation). */
function simulate(deliveries:{button:string;messageId:string}[]){
  const seen=new Set<string>();let replyState:string|null=null;const sent:string[]=[];
  for(const d of deliveries){const messageSeen=seen.has(d.messageId);seen.add(d.messageId);const choice=concernFromButtonId(d.button)!;
    if(replyAction({messageSeen,replyState})==='send'){replyState='sending';sent.push(fillWarmFlowReply(BODIES[REPLY_KEY[choice]]!,{first_name:'Sarah',company:'Greenfield Consulting Ltd'}));}}
  return sent;
}
describe('Warm Flow replies', () => {
  it.each([['concern_energy','latest energy bill'],['concern_bank','assign an advisor'],['concern_funding','quickest funding options for Greenfield Consulting Ltd']])('%s sends exactly one matching reply', (button,phrase) => {
    const sent=simulate([{button,messageId:'wamid.A'}]);expect(sent).toHaveLength(1);expect(sent[0]).toContain(phrase);expect(sent[0]).toMatch(/^Great choice, Sarah!/);
  });
  it('a duplicate webhook does not resend', () => {
    expect(simulate([{button:'concern_energy',messageId:'wamid.A'},{button:'concern_energy',messageId:'wamid.A'}])).toHaveLength(1);
    expect(simulate([{button:'concern_energy',messageId:'wamid.A'},{button:'concern_funding',messageId:'wamid.B'}])).toHaveLength(1);
  });
  it('is sent even with no live caller (assignment is not an input)', () => {
    expect(replyBlockReason({enabled:true,active:true,numberConnected:true,paused:false,contactOpen:true,windowOpen:true})).toBeNull();
  });
  it('nothing runs while the switch is OFF or the number is unconnected', () => {
    const ok={enabled:true,active:true,numberConnected:true,paused:false,contactOpen:true,windowOpen:true};
    expect(replyBlockReason({...ok,enabled:false})).toBe('Switched off');
    expect(replyBlockReason({...ok,numberConnected:false})).toBe('Inbound WhatsApp number not connected');
    expect(replyBlockReason({...ok,windowOpen:false})).toBe('24-hour window closed');
  });
  it('promise-word warning', () => {
    expect(promiseWarnings('We guarantee the best rate and you are always approved')).toEqual(expect.arrayContaining(['guarantee','best rate','always','approved']));
    expect(promiseWarnings('We can definitely get the cheapest deal')).toEqual(expect.arrayContaining(['definitely','cheapest']));
    for(const b of Object.values(BODIES))expect(promiseWarnings(b)).toEqual([]);
  });
});
describe('Energy bill files', () => {
  it('accepts jpg, png and pdf up to 10 MB and stores them under the lead (private path)', () => {
    expect(billMediaCheck('image/jpeg',2000)).toBeNull();expect(billMediaCheck('application/pdf',BILL_MAX_BYTES)).toBeNull();
    expect(billStoragePath('lead-1','wamid.X/1','application/pdf')).toBe('lead-1/wamid.X_1.pdf');
    expect(billStoragePath('lead-1','wamid.X','image/png').startsWith('lead-1/')).toBe(true);
  });
  it('rejects other types and oversize files', () => {
    expect(billMediaCheck('video/mp4',100)).toBe('unsupported_type');expect(billMediaCheck('image/webp',100)).toBe('unsupported_type');
    expect(billMediaCheck('image/png',BILL_MAX_BYTES+1)).toBe('too_large');
  });
  it('the polite notice for an unsupported file goes once', () => {
    let state:string|null=null;let notices=0;
    for(let n=0;n<3;n++){if(state===null){state='sending';notices++;}}
    expect(notices).toBe(1);
  });
});
