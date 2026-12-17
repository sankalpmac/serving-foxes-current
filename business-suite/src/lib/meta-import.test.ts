import { describe, it, expect } from 'vitest';
import { suggestProcess, effectiveProcess, mappingLabel, importPreview, clampImportRange, importAllowsWhatsApp, callNowOrder, metaConnection, fillMissing, type MetaLeadData } from './meta-leads';
import { pickCaller } from './inbound';
const lead=(id:string,phone:string,email:string,created='2026-11-19T10:00:00Z'):MetaLeadData=>({id,created_time:created,field_data:[{name:'full_name',values:['A B']},{name:'phone_number',values:[phone]},{name:'email',values:[email]}]});
const empty={leadgenIds:new Set<string>(),phones:new Set<string>(),emails:new Set<string>()};
describe('Meta form mapping',()=>{
  it('suggests by keywords',()=>{expect(suggestProcess('Cut your energy bill')).toBe('energy');expect(suggestProcess('Business loan form')).toBe('funding');expect(suggestProcess('Open a bank account')).toBe('account_opening');expect(suggestProcess('Card terminal offer')).toBe('card_terminals');});
  it('requires confirmation',()=>{expect(effectiveProcess({process:'energy',confirmed_at:null})).toBeNull();expect(effectiveProcess({process:'energy',confirmed_at:'2026-11-19'})).toBe('energy');});
  it('unmapped shows Process needed',()=>{expect(mappingLabel({process:null,confirmed_at:null})).toBe('Process needed');expect(mappingLabel(null)).toBe('Process needed');});
  it('ad set override beats campaign and form',()=>{const o=[{level:'campaign',external_id:'1',process:'funding',confirmed_at:'x'},{level:'adset',external_id:'2',process:'card_terminals',confirmed_at:'x'}];expect(effectiveProcess({process:'energy',confirmed_at:'x'},o,{campaign_id:'1',adset_id:'2'})).toBe('card_terminals');expect(effectiveProcess({process:'energy',confirmed_at:'x'},o,{campaign_id:'1'})).toBe('funding');});
});
describe('Import',()=>{
  it('dry run counts and de-duplicates by leadgen id, phone, email',()=>{
    const rows=[lead('1','07700900001','a@x.com'),lead('2','07700900001','b@x.com'),lead('3','','c@x.com'),{id:'4',field_data:[]},lead('5','07700900005','d@x.com')];
    const known={leadgenIds:new Set(['5']),phones:new Set<string>(),emails:new Set<string>()};
    expect(importPreview(rows,known)).toEqual({total:5,existing:2,noContact:1,create:2});
    expect(importPreview(rows,empty).create).toBe(3);
  });
  it('never overwrites with blanks',()=>{expect(fillMissing({phone:'+447',email:null},{phone:'',email:'a@x.com',company:''})).toEqual({email:'a@x.com'});});
  it('range defaults to 14 days and caps at 90',()=>{const now=Date.parse('2026-11-19T00:00:00Z');const d=clampImportRange(undefined,undefined,now);expect(now-d.from).toBe(14*86400000);const c=clampImportRange('2026-01-01T00:00:00Z',undefined,now);expect(now-c.from).toBe(90*86400000);});
  it('imported leads get no WhatsApp by default',()=>{const now=Date.parse('2026-11-19T12:00:00Z');expect(importAllowsWhatsApp({sendWhatsApp:false,maxHours:24},'2026-11-19T11:00:00Z',true,now)).toBe(false);expect(importAllowsWhatsApp({sendWhatsApp:true,maxHours:24},'2026-11-19T11:00:00Z',false,now)).toBe(false);expect(importAllowsWhatsApp({sendWhatsApp:true,maxHours:24},'2026-11-17T11:00:00Z',true,now)).toBe(false);expect(importAllowsWhatsApp({sendWhatsApp:true,maxHours:24},'2026-11-19T11:00:00Z',true,now)).toBe(true);});
});
describe('Routing and priority',()=>{
  it('live newest first, then imported oldest first',()=>{const r=callNowOrder([{id:'i1',imported:true,received_at:'2026-11-10T00:00:00Z'},{id:'l1',received_at:'2026-11-19T09:00:00Z'},{id:'i2',imported:true,received_at:'2026-11-05T00:00:00Z'},{id:'l2',received_at:'2026-11-19T10:00:00Z'}]);expect(r.map(x=>x.id)).toEqual(['l2','l1','i2','i1']);});
  it('picks a live caller in the process with fewest open, respecting cap',()=>{const c=[{id:'a',live:true,inProcess:true,role:'member',open:3},{id:'b',live:true,inProcess:true,role:'member',open:1},{id:'c',live:true,inProcess:false,role:'member',open:0},{id:'d',live:false,inProcess:true,role:'member',open:0}];expect(pickCaller(c,15,null)).toBe('b');expect(pickCaller(c.map(x=>({...x,open:15})),15,null)).toBeNull();});
  it('connection status reflects missing credentials',()=>{const s=metaConnection({META_APP_SECRET:'x'});expect(s.ready).toBe(false);expect(s.missing).toEqual(['META_VERIFY_TOKEN','META_PAGE_ACCESS_TOKEN']);});
});
