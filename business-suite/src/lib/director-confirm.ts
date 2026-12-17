/** Warm Flow director-confirmation rules. Pure: shared by the server sender, reply handler and tests. */
export type DirectorReply='yes'|'no'|'optout'|'other';
const OPT_OUT=/\b(stop|unsubscribe|remove me|opt ?out|don'?t (message|contact|text)|do not (message|contact|text)|no more messages)\b/i;
const YES=/^(yes|yes,? i'?m a director|yes i am|i am|i'?m a director|i am a director|i am the director|correct|that'?s me|yep|yeah|confirm(ed)?)\b/i;
const NO=/^(no|nope|not me|i'?m not( a| the)? director|i am not( a| the)? director|not a director|wrong person)\b/i;
/** Opt-out wording always wins, even inside a "Yes". */
export function classifyDirectorReply(text:string):DirectorReply{
  const t=text.trim().toLowerCase().replace(/[’]/g,"'");
  if(!t)return 'other';
  if(OPT_OUT.test(t))return 'optout';
  if(NO.test(t)||/\bnot (a|the) director\b/.test(t))return 'no';
  if(YES.test(t))return 'yes';
  return 'other';
}
/** UK mobile in any common format → digits (447…), else null. */
export function ukMobile(raw:string|null|undefined){
  let n=(raw??'').replace(/\D/g,'');
  if(n.startsWith('0044'))n=n.slice(2);else if(n.startsWith('07'))n=`44${n.slice(1)}`;
  return /^447\d{9}$/.test(n)?n:null;
}
export function realCompanyNumber(v:string|null|undefined){const n=(v??'').trim().toUpperCase();return /^(?:\d{8}|[A-Z]{2}\d{6})$/.test(n)&&!n.startsWith('MANUAL')?n:null;}
/** Daily cap with gradual ramp-up: start_cap on day 1, +ramp_step each day, never above max_cap. */
export function dailyCap(s:{start_cap:number;ramp_step:number;max_cap:number;ramp_started_on:string|null},today:string){
  if(!s.ramp_started_on)return Math.min(s.start_cap,s.max_cap);
  const days=Math.max(0,Math.floor((Date.parse(today)-Date.parse(s.ramp_started_on))/86400000));
  return Math.min(s.max_cap,s.start_cap+days*s.ramp_step);
}
export function noReplyExpired(sentAt:string|null,days:number,now=Date.now()){return !!sentAt&&now-Date.parse(sentAt)>=days*86400000;}
/** Why the sender must stop automatically, or null. */
export function directorStopReason(a:{paused:boolean;quality:string|null;errorStreak:number;errorLimit:number}){
  if(a.paused)return 'WhatsApp account paused';
  if(a.quality&&/^(red|low)$/i.test(a.quality))return 'WhatsApp quality rating is low';
  if(a.errorStreak>=a.errorLimit)return 'Repeated WhatsApp errors';
  return null;
}
/** Can this send happen now? Order matters: switch, number, stops, cap. */
export function directorCanSend(c:{enabled:boolean;numberConnected:boolean;approved:boolean;stopReason:string|null;sentToday:number;cap:number}){
  if(!c.enabled)return 'Switched off';
  if(!c.numberConnected)return 'Inbound WhatsApp number not connected';
  if(!c.approved)return 'WhatsApp template not approved yet';
  if(c.stopReason)return c.stopReason;
  if(c.sentToday>=c.cap)return 'Daily limit reached';
  return null;
}
type Row={state:string;sent_at:string|null;delivered_at:string|null;read_at:string|null;converted_at:string|null;lead_id:string};
/** Funnel counts. Delivered/read count anything that reached that point, even after a reply. */
export function directorFunnel(rows:Row[],items:{lead_id:string;received_at:string;first_call_at:string|null}[]){
  const minutes=items.filter(i=>i.first_call_at).map(i=>Math.round((Date.parse(i.first_call_at!)-Date.parse(i.received_at))/60000)).sort((a,b)=>a-b);
  return {sent:rows.filter(r=>r.sent_at).length,delivered:rows.filter(r=>r.delivered_at).length,read:rows.filter(r=>r.read_at).length,confirmed:rows.filter(r=>r.state==='confirmed').length,declined:rows.filter(r=>r.state==='declined').length,noReply:rows.filter(r=>r.state==='no_reply').length,notOnWhatsApp:rows.filter(r=>r.state==='not_on_whatsapp').length,converted:rows.filter(r=>r.converted_at).length,medianMinutes:minutes.length?minutes[Math.floor(minutes.length/2)]!:null};
}
/** Companies House names are usually "SURNAME, Firstname Middle". Returns a friendly first name or null. */
export function firstNameFromCompaniesHouse(raw:string|null|undefined){
  const v=(raw??'').trim();if(!v)return null;
  const given=v.includes(',')?v.split(',')[1]!.trim():v;
  const first=given.split(/\s+/)[0]??'';if(!/^[a-z'-]{2,}$/i.test(first))return null;
  return first[0]!.toUpperCase()+first.slice(1).toLowerCase();
}
/** Parameters by template shape. 3 = sf_warm_flow_director_confirm (first name, sender, company; no company number).
 *  4 = bank_account_confirm_am (needs a real company number). Returns a block reason string when it cannot be filled. */
export function directorTemplateParameters(bodyText:string,v:{first:string;sender:string;agent:string;company:string;companyNumber:string}):string[]|string{
  const count=new Set(bodyText.match(/\{\{\d+\}\}/g)??[]).size;
  if(count===3)return [v.first,v.sender,v.company];
  if(count===4){const n=realCompanyNumber(v.companyNumber);return n?[v.first,v.agent,v.company,n]:'A registered company number is needed for this template';}
  return 'Template parameters not supported';
}

/* ---------- Second message: "biggest concern" reply buttons (inside the 24-hour window, no template). ---------- */
export type Concern='energy'|'account_opening'|'funding';
export const CONCERN_BUTTON_IDS={energy:'concern_energy',account_opening:'concern_bank',funding:'concern_funding'} as const;
export const BUTTON_TITLE_MAX=20;
/** Error text when a button title is empty, too long or duplicated; null when all three are fine. */
export function concernButtonsError(titles:string[]){
  if(titles.length!==3)return 'Three buttons are needed';
  for(const t of titles){if(!t.trim())return 'Button titles cannot be empty';if([...t].length>BUTTON_TITLE_MAX)return `“${t}” is longer than ${BUTTON_TITLE_MAX} characters`;}
  if(new Set(titles.map(t=>t.trim().toLowerCase())).size!==3)return 'Button titles must be different';
  return null;
}
export function concernFromButtonId(id:string|null|undefined):Concern|null{
  const hit=Object.entries(CONCERN_BUTTON_IDS).find(([,v])=>v===id);return hit?hit[0] as Concern:null;
}
const OPT=/\b(stop|unsubscribe|remove me|opt ?out|don'?t (message|contact|text)|do not (message|contact|text)|no more messages|leave me alone)\b/i;
/** Deterministic pass for typed answers. Opt-out always wins. null = rules can't decide (AI next, then Account opening). */
export function concernByRules(text:string):Concern|'optout'|null{
  const t=text.toLowerCase();if(OPT.test(t))return 'optout';
  const hits:Concern[]=[];
  if(/\b(energy|electric\w*|gas|bills?)\b/.test(t))hits.push('energy');
  if(/\b(bank\w*|account|payments?|cards?|terminals?)\b/.test(t))hits.push('account_opening');
  if(/\b(fund\w*|loans?|financ\w*|borrow\w*)\b/.test(t))hits.push('funding');
  return hits.length===1?hits[0]!:null;
}
/** Bank & payments may also want card terminals: the caller sees a one-click change. */
export const concernCallerNote=(c:Concern)=>c==='account_opening'?'Chose Bank & payments: card payments / terminals may be wanted.':null;
/** Is the WhatsApp customer-service window (24h since their last message) still open? */
export const customerWindowOpen=(lastInboundAt:string|null,now=Date.now())=>!!lastInboundAt&&now-Date.parse(lastInboundAt)<24*3600000;
/** Why the second message cannot go out, or null. Sent once per lead, only after a Yes. */
export function concernBlockReason(c:{enabled:boolean;active:boolean;numberConnected:boolean;paused:boolean;contactOpen:boolean;windowOpen:boolean;alreadySent:boolean;reply:DirectorReply}){
  if(c.reply!=='yes')return 'Only sent after Yes';
  if(c.alreadySent)return 'Already sent';
  if(!c.enabled)return 'Switched off';
  if(!c.active)return 'Message not active';
  if(!c.numberConnected)return 'Inbound WhatsApp number not connected';
  if(c.paused)return 'WhatsApp account paused';
  if(!c.contactOpen)return 'Contact stopped or opted out';
  if(!c.windowOpen)return '24-hour window closed';
  return null;
}
/** What to do with an answer, given the inbound item's state. */
export function concernRouting(i:{routing_state:string;first_call_at:string|null;process:string|null},chosen:Concern):'distribute'|'reroute'|'keep'|'same'{
  if(i.first_call_at)return 'keep';
  if(['pending','waiting','process_needed'].includes(i.routing_state))return 'distribute';
  return i.process===chosen?'same':'reroute';
}
/** Held items go to callers when the answer arrives or the wait runs out. */
export const holdExpired=(holdUntil:string|null,now=Date.now())=>!holdUntil||Date.parse(holdUntil)<=now;
/** Interactive reply-buttons payload for the second message. */
export type WarmFlowButton={id:string;title:string};
export const CONCERN_KEY='warm_flow_concern_question';
export function concernPayload(to:string,body:string,buttons:WarmFlowButton[]){
  return {messaging_product:'whatsapp',to,type:'interactive',interactive:{type:'button',body:{text:body},action:{buttons:buttons.map(b=>({type:'reply',reply:{id:b.id,title:b.title}}))}}};
}
/** What a "Yes" delivery does about the concern question. A repeated delivery (same message id) or an
 *  already-reserved question never sends again; an unfinished first attempt (state still empty) may be retried. */
export function yesDeliveryAction(a:{messageSeen:boolean;concernState:string|null}):'send'|'skip'{
  return a.messageSeen||a.concernState!==null?'skip':'send';
}

/* ---------- Automatic reply per concern choice, and energy bill media. ---------- */
export const REPLY_KEY:Record<Concern,string>={energy:'warm_flow_reply_energy',account_opening:'warm_flow_reply_bank',funding:'warm_flow_reply_funding'};
/** Fills {first_name} and {company}; missing values fall back to friendly words. */
export function fillWarmFlowReply(body:string,v:{first_name:string|null;company:string|null}){
  return body.replaceAll('{first_name}',v.first_name?.trim()||'there').replaceAll('{company}',v.company?.trim()||'your company');
}
const PROMISE=['guarantee','guaranteed','definitely','always','best rate','cheapest','approved','approval guaranteed','100%','instant approval','save you'];
/** Promise words found in a message (case-insensitive, whole words). Empty = fine. */
export function promiseWarnings(text:string){
  const t=text.toLowerCase();return PROMISE.filter(w=>new RegExp(`(^|[^a-z])${w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}([^a-z]|$)`).test(t));
}
/** Reply goes once per lead: never when the message was seen before or a reply is already reserved. */
export function replyAction(a:{messageSeen:boolean;replyState:string|null}):'send'|'skip'{return a.messageSeen||a.replyState!==null?'skip':'send';}
/** Why the reply cannot go now, or null. Does not depend on caller assignment. */
export function replyBlockReason(c:{enabled:boolean;active:boolean;numberConnected:boolean;paused:boolean;contactOpen:boolean;windowOpen:boolean}){
  if(!c.enabled)return 'Switched off';if(!c.active)return 'Message not active';
  if(!c.numberConnected)return 'Inbound WhatsApp number not connected';if(c.paused)return 'WhatsApp account paused';
  if(!c.contactOpen)return 'Contact stopped or opted out';if(!c.windowOpen)return '24-hour window closed';return null;
}
export const BILL_TYPES:Record<string,string>={'image/jpeg':'jpg','image/png':'png','application/pdf':'pdf'};
export const BILL_MAX_BYTES=10*1024*1024;
/** null = accept; otherwise the reason it is refused. */
export function billMediaCheck(mime:string|null|undefined,size:number|null|undefined){
  const m=(mime??'').split(';')[0]!.trim().toLowerCase();
  if(!BILL_TYPES[m])return 'unsupported_type';
  if(!size||size<=0)return 'unknown_size';
  if(size>BILL_MAX_BYTES)return 'too_large';
  return null;
}
export const billStoragePath=(leadId:string,messageId:string,mime:string)=>`${leadId}/${messageId.replace(/[^A-Za-z0-9._-]/g,'_')}.${BILL_TYPES[mime]}`;
export const BILL_REJECT_TEXT='Thanks! We can only accept a photo (JPG or PNG) or a PDF of your energy bill, up to 10 MB. Could you send it in one of those formats?';
