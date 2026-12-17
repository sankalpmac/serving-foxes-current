import { describe, expect, it } from 'vitest';
import { PIPELINE_STAGES, nextAutomaticStage, readyToDistribute, intentByRules, templateForIntent, readinessReady } from './inbound-pipeline';
const on={pipeline_auto:true,handoff_seconds:120};
const t0='2026-11-19T10:00:00Z';const at=(s:number)=>Date.parse(t0)+s*1000;
const item=(o:Partial<{process:string|null;routing_state:string;whatsapp_status:string|null;whatsapp_started_at:string|null}>)=>({process:'funding',routing_state:'pending',whatsapp_status:'queued',whatsapp_started_at:null,received_at:t0,...o});
describe('inbound pipeline order', () => {
  it('runs ingest, then WhatsApp, then distribution', () => {
    expect(PIPELINE_STAGES).toEqual(['ingest','whatsapp','distribute']);
    expect(nextAutomaticStage(item({}),on,at(0))).toBe('whatsapp');
    expect(nextAutomaticStage(item({whatsapp_status:'sent',whatsapp_started_at:t0}),on,at(1))).toBe('distribute');
  });
  it('stops at Process needed until a person chooses', () => {
    expect(nextAutomaticStage(item({process:null,routing_state:'process_needed'}),on,at(500))).toBeNull();
  });
  it('hands off to callers after 120 seconds even if WhatsApp is still sending', () => {
    const sending=item({whatsapp_status:'sending',whatsapp_started_at:t0});
    expect(nextAutomaticStage(sending,on,at(119))).toBeNull();
    expect(nextAutomaticStage(sending,on,at(120))).toBe('distribute');
    expect(readyToDistribute(sending,30,at(30))).toBe(true);
  });
  it('Not on WhatsApp skips the step without blocking distribution', () => {
    expect(nextAutomaticStage(item({whatsapp_status:'not_on_whatsapp',whatsapp_started_at:t0}),on,at(1))).toBe('distribute');
  });
  it('blocked or failed WhatsApp never blocks distribution', () => {
    for(const s of ['blocked','failed','skipped','window_queued'])expect(nextAutomaticStage(item({whatsapp_status:s,whatsapp_started_at:t0}),on,at(1))).toBe('distribute');
    // blocked before the WhatsApp stage even started (e.g. no opt-in) still distributes immediately
    expect(nextAutomaticStage(item({whatsapp_status:'blocked'}),on,at(0))).toBe('distribute');
  });
  it('nothing runs while the master switch is OFF', () => {
    const off={pipeline_auto:false,handoff_seconds:120};
    for(const s of ['queued','sent','blocked','sending'])expect(nextAutomaticStage(item({whatsapp_status:s}),off,at(10_000))).toBeNull();
  });
});
describe('intent-based first template', () => {
  const intents=[{key:'amount_quote',label:'Amount',keywords:['how much','quote','borrow']},{key:'call_back',label:'Call back',keywords:['call me','ring me']},{key:'unsure',label:'Unsure',keywords:['not sure']}];
  const templates=[{variant:'default',template_name:'funding_general'},{variant:'amount_quote',template_name:'funding_amount'},{variant:'call_back',template_name:''}];
  it('picks the variant for the intent from the customer words', () => {
    const i=intentByRules('Hi, I would like to borrow £50k, can you quote?',intents);expect(i).toBe('amount_quote');
    expect(templateForIntent(templates,i)?.template_name).toBe('funding_amount');
  });
  it('falls back to the general variant when undecided or the variant has no template', () => {
    expect(intentByRules('Hello there',intents)).toBeNull();
    expect(templateForIntent(templates,null)?.template_name).toBe('funding_general');
    expect(templateForIntent(templates,'call_back')?.template_name).toBe('funding_general');
    expect(intentByRules('Not sure, call me',intents)).toBeNull(); // tie → AI or general
  });
  it('readiness requires every item', () => {
    expect(readinessReady([{key:'a',label:'',ok:true,detail:''},{key:'b',label:'',ok:false,detail:''}])).toBe(false);
  });
});
