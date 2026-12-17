import { z } from 'zod';
export const metaWebhookSchema=z.object({object:z.literal('page'),entry:z.array(z.object({id:z.string().max(200),changes:z.array(z.object({field:z.string().max(100),value:z.object({leadgen_id:z.string().max(200).optional(),form_id:z.string().max(200).optional(),page_id:z.string().max(200).optional(),ad_id:z.string().max(200).optional(),created_time:z.number().optional()}).passthrough()})).max(100)})).max(100)});
export function normalizeUKPhone(value:string){let s=value.replace(/\D/g,'');if(s.startsWith('0044'))s=s.slice(2);if(s.startsWith('0'))s='44'+s.slice(1);return s?'+'+s:'';}
export type MetaLeadData={id:string;created_time?:string;field_data?:{name:string;values:string[]}[];form_id?:string;ad_id?:string;platform?:string;[key:string]:unknown};
export function metaContact(data:MetaLeadData){const fields=Object.fromEntries((data.field_data??[]).map(f=>[f.name.toLowerCase(),f.values.join(', ').trim()]));return {name:fields['full_name']||[fields['first_name'],fields['last_name']].filter(Boolean).join(' '),email:fields['email']?.toLowerCase()||'',phone:normalizeUKPhone(fields['phone_number']||fields['phone']||''),company:fields['company_name']||fields['company']||'',job_title:fields['job_title']||'',external_id:data.id};}
export function explicitMetaConsent(data:MetaLeadData,consentField:string|null,wording:string|null){if(!consentField?.trim()||!wording?.trim())return null;const f=data.field_data?.find(f=>f.name===consentField);if(!f||!f.values.some(v=>/^(yes|true|1|i agree|agree|opt.?in|consent)$/i.test(v.trim())))return null;return {at:data.created_time||new Date().toISOString(),note:`Form ${data.form_id??'unknown'} · ${wording} · ${f.name}: ${f.values.join(', ')}`};}
const blank=(v:unknown)=>v===null||v===undefined||(typeof v==='string'&&!v.trim());
/** Fields to write onto an existing lead: only fills empty fields with non-blank incoming values. */
export function fillMissing(existing:Record<string,unknown>,incoming:Record<string,unknown>){return Object.fromEntries(Object.entries(incoming).filter(([k,v])=>!blank(v)&&blank(existing[k])));}
export function answersOf(data:MetaLeadData){return Object.fromEntries((data.field_data??[]).map(f=>[f.name,f.values.join(', ')]));}
export const SAMPLE_TEST_LEAD:MetaLeadData={id:'TEST-LEAD',created_time:'2026-01-01T09:00:00+0000',form_id:'TEST-FORM',platform:'fb',field_data:[{name:'full_name',values:['TEST Lead']},{name:'email',values:['test@example.invalid']},{name:'phone_number',values:['07700900000']},{name:'company_name',values:['TEST Ltd']}]};
export type MetaProcess='energy'|'funding'|'account_opening'|'card_terminals';
const KEYWORDS:[MetaProcess,RegExp][]=[['energy',/energy|bill|gas|electric/i],['funding',/fund|loan|financ|borrow/i],['card_terminals',/terminal|card/i],['account_opening',/bank|account/i]];
/** Suggests a process from a Meta form name; never applied until an Admin confirms it. */
export function suggestProcess(name:string):MetaProcess|null{for(const [p,r] of KEYWORDS)if(r.test(name))return p;return null;}
type MapRow={process?:string|null;confirmed_at?:string|null}|null|undefined;
/** Process that takes effect: ad set override, then campaign override, then the form; each only once confirmed. */
export function effectiveProcess(form:MapRow,overrides:{level:string;external_id:string;process:string;confirmed_at:string|null}[]=[],ids:{campaign_id?:string|null;adset_id?:string|null}={}){
  const pick=(lvl:string,id?:string|null)=>id?overrides.find(o=>o.level===lvl&&o.external_id===id&&o.confirmed_at):undefined;
  const o=pick('adset',ids.adset_id)??pick('campaign',ids.campaign_id);if(o)return o.process;
  return form?.process&&form.confirmed_at?form.process:null;
}
export function mappingLabel(form:MapRow){return form?.process&&form.confirmed_at?form.process:'Process needed';}
/** Dry-run classification of fetched leads; pure, changes nothing. */
export function importPreview(leads:MetaLeadData[],known:{leadgenIds:Set<string>;phones:Set<string>;emails:Set<string>}){
  let existing=0,noContact=0,create=0;const seenP=new Set<string>(),seenE=new Set<string>();
  for(const l of leads){const c=metaContact(l);
    if(!c.email&&!c.phone){noContact++;continue;}
    if(known.leadgenIds.has(l.id)||(c.phone&&(known.phones.has(c.phone)||seenP.has(c.phone)))||(c.email&&(known.emails.has(c.email)||seenE.has(c.email)))){existing++;}else create++;
    if(c.phone)seenP.add(c.phone);if(c.email)seenE.add(c.email);}
  return {total:leads.length,existing,noContact,create};
}
export function clampImportRange(fromIso:string|undefined,toIso:string|undefined,now=Date.now()){
  const to=Math.min(toIso?Date.parse(toIso):now,now);const max=90*86400000;let from=fromIso?Date.parse(fromIso):to-14*86400000;
  if(!Number.isFinite(from)||!Number.isFinite(to)||from>to)throw new Error('Invalid date range');if(to-from>max)from=to-max;return {from,to};
}
/** Imported leads only get a first WhatsApp when the admin ticked it, the lead is young enough and opted in. */
export function importAllowsWhatsApp(opts:{sendWhatsApp:boolean;maxHours:number},createdTime:string|undefined,optedIn:boolean,now=Date.now()){
  if(!opts.sendWhatsApp||!optedIn||!createdTime)return false;return now-Date.parse(createdTime)<=opts.maxHours*3600000;
}
/** Call-now order: live leads newest first, then imported leads oldest-waiting first. */
export function callNowOrder<T extends {imported?:boolean;received_at:string}>(items:T[]){
  const live=items.filter(i=>!i.imported).sort((a,b)=>Date.parse(b.received_at)-Date.parse(a.received_at));
  const imp=items.filter(i=>i.imported).sort((a,b)=>Date.parse(a.received_at)-Date.parse(b.received_at));
  return [...live,...imp];
}
export function metaConnection(env:Record<string,string|undefined>){
  const items={verifyToken:!!env['META_VERIFY_TOKEN'],appSecret:!!env['META_APP_SECRET'],pageToken:!!env['META_PAGE_ACCESS_TOKEN']};
  return {...items,ready:items.verifyToken&&items.appSecret&&items.pageToken,missing:Object.entries({META_VERIFY_TOKEN:items.verifyToken,META_APP_SECRET:items.appSecret,META_PAGE_ACCESS_TOKEN:items.pageToken}).filter(([,v])=>!v).map(([k])=>k)};
}
