import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import type { WhatsAppTemplate } from './whatsapp';
import { ukLandline } from './whatsapp';
import { resolveWhatsAppSender, checkConnectedSender, type SendUse, type WaNumber } from './whatsapp-sender';
import { accountRoute, requireInboundApproval } from './whatsapp-account';
import { numberGraph, numberTemplates, directNumberHealth, loadWhatsAppNumber } from './whatsapp-account.server';
/** Proof that a send was routed through resolveWhatsAppSender; required for every /messages call. */
export type WhatsAppSender={readonly numberId:string;readonly inbound:boolean;readonly __checked:true;readonly director?:boolean;readonly templateName?:string;readonly concern?:boolean};
export async function connectedQuality(number?:WaNumber){if(number?.token_secret_name)return (await directNumberHealth(number)).quality;const r=await whatsappRequest('/phone_number?fields=quality_rating') as unknown as {quality_rating?:string};return r.quality_rating??null;}
let connectedCache:{at:number;id:string|null}|undefined;
async function connectedPhoneId(){
  if(connectedCache&&Date.now()-connectedCache.at<300000)return connectedCache.id;
  const r=await whatsappRequest('/phone_number?fields=id') as unknown as {id?:string};connectedCache={at:Date.now(),id:r.id??null};return connectedCache.id;
}
/** Resolves and verifies the sending number. Throws (nothing sent) when the rules refuse it. */
export async function whatsappSender(db:SupabaseClient<Database>,ctx:{use:SendUse;leadId?:string|null;templateName?:string}):Promise<WhatsAppSender>{
  const numbers=await db.from('whatsapp_numbers').select('*');if(numbers.error)throw numbers.error;
  let direction:string|null=null;let cont=false;
  if(ctx.leadId){const l=await db.from('leads').select('follow_up_direction,whatsapp_continue_on_inbound').eq('id',ctx.leadId).single();if(l.error)throw l.error;direction=l.data.follow_up_direction;cont=!!l.data.whatsapp_continue_on_inbound;}
  let warmFlow=false,directorTemplate:string|null=null,directorConfirmed=false;
  if(ctx.use==='director_concern'){if(!ctx.leadId)throw new Error('Refused: no lead.');const [nc,dc]=await Promise.all([db.from('new_companies').select('company_number').eq('lead_id',ctx.leadId).limit(1),db.from('director_confirmations').select('id').eq('lead_id',ctx.leadId).eq('state','confirmed').limit(1)]);if(nc.error)throw nc.error;if(dc.error)throw dc.error;warmFlow=!!nc.data.length;directorConfirmed=!!dc.data.length;}
  if(ctx.use==='director_confirm'){if(!ctx.leadId)throw new Error('Refused: no lead.');const [nc,ds]=await Promise.all([db.from('new_companies').select('company_number').eq('lead_id',ctx.leadId).limit(1),db.from('director_confirm_settings').select('template_name').eq('id',1).single()]);if(nc.error)throw nc.error;if(ds.error)throw ds.error;warmFlow=!!nc.data.length;directorTemplate=ds.data.template_name;}
  const list=numbers.data as WaNumber[];const r=resolveWhatsAppSender(list,{use:ctx.use,leadDirection:direction,continueOnInbound:cont,warmFlow,templateName:ctx.templateName??null,directorTemplate,directorConfirmed});
  if(!r.ok)throw new Error(r.reason);
  const route=accountRoute(r.number);
  let connectedId:string|null;
  if(route.mode==='direct'){
    const health=await directNumberHealth(r.number);
    if(!health.connected||!health.subscribed||r.number.account_paused)throw new Error('Inbound WhatsApp number not connected or account paused/subscription missing.');
    if(!health.nameMatches)throw new Error('Inbound display name is not Serving Foxes; change it in Meta before messaging.');
    connectedId=health.phoneId;
  }else connectedId=await connectedPhoneId();
  const refused=checkConnectedSender(list,r.number,connectedId,direction,ctx.use==='director_confirm'||ctx.use==='director_concern');if(refused)throw new Error(refused);
  if(r.inbound&&(ctx.use==='director_confirm'||ctx.use==='director_concern')){
    const settings=await db.from('director_confirm_settings').select('enabled,paused_reason,template_name,language').eq('id',1).single();if(settings.error)throw settings.error;
    if(!settings.data.enabled||settings.data.paused_reason)throw new Error('Warm Flow switched off or paused');
    requireInboundApproval(await whatsappTemplates(r.number),settings.data.template_name,settings.data.language);
  }
  return {numberId:r.number.id,inbound:r.inbound,__checked:true,...(ctx.use==='director_confirm'?{director:true,templateName:ctx.templateName??''}:{}),...(ctx.use==='director_concern'?{concern:true}:{})};
}
export async function whatsappRequest(path: string, body?: unknown, sender?: WhatsAppSender) {
  if(sender?.concern&&!['interactive','text'].includes(String((body as {type?:string}|undefined)?.type)))throw new Error('Refused: this sender only sends Warm Flow conversation messages.');
  if(sender?.director&&(body as {template?:{name?:string}}|undefined)?.template?.name!==sender.templateName)throw new Error('Refused: the inbound number only sends the director-confirmation template.');
  if(path.startsWith('/messages')&&ukLandline((body as {to?:string}|undefined)?.to))throw new Error('This is a UK landline, which cannot receive WhatsApp. Use a mobile number (07…) or call/email instead.');
  if(path.startsWith('/messages')&&!sender?.__checked)throw new Error('Refused: WhatsApp send has no verified sending number.');
  if(sender?.inbound){
    const number=await loadWhatsAppNumber(sender.numberId);
    if(number.purpose!=='inbound'||!number.active||number.account_paused)throw new Error('Inbound WhatsApp number inactive or paused.');
    const template=(body as {template?:{name?:string;language?:{code?:string}}}|undefined)?.template;
    if(template)requireInboundApproval(await whatsappTemplates(number),template.name??'',template.language?.code??'');
    if(sender.director||sender.concern){const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');const s=await db.from('director_confirm_settings').select('enabled,paused_reason,template_name,language').eq('id',1).single();if(s.error)throw s.error;if(!s.data.enabled||s.data.paused_reason)throw new Error('Warm Flow switched off or paused');requireInboundApproval(await whatsappTemplates(number),s.data.template_name,s.data.language);}
    const route=accountRoute(number);
    if(route.mode==='direct')return await numberGraph(number,`/${route.phoneId}/messages`,body) as Awaited<ReturnType<typeof gatewayRequest>>;
    const refused=checkConnectedSender([number],number,await connectedPhoneId(),'inbound',true);if(refused)throw new Error(refused);
  }
  return gatewayRequest(path,body);
}
async function gatewayRequest(path:string,body?:unknown){
  const key=process.env['LOVABLE_API_KEY']; const connection=process.env['WHATSAPP_API_KEY'];
  if(!key||!connection)throw new Error('WhatsApp Business is not connected.');
  const r=await fetch(`https://connector-gateway.lovable.dev/whatsapp${path}`,{method:body?'POST':'GET',headers:{Authorization:`Bearer ${key}`,'X-Connection-Api-Key':connection,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  if(!r.ok){const text=await r.text();console.error(`WhatsApp [${r.status}]: ${text}`);throw new Error(`WhatsApp [${r.status}]: ${text}`);}
  return await r.json() as {data?:WhatsAppTemplate[];messages?:{id:string}[];paging?:{cursors?:{after?:string};next?:string}};
}
let templateCache:{key:string;expires:number;data:WhatsAppTemplate[]}|undefined;
let pendingTemplates:{key:string;promise:Promise<WhatsAppTemplate[]>}|undefined;
let templateCooldown=0;
async function fetchTemplates(){
  const templates:WhatsAppTemplate[]=[];let after='';
  for(let i=0;i<5;i++){const r=await whatsappRequest(`/message_templates?limit=100${after?`&after=${encodeURIComponent(after)}`:''}`);templates.push(...(r.data??[]));if(!r.paging?.next)break;after=r.paging.cursors?.after??'';if(!after)break;}
  return templates;
}
export async function whatsappTemplates(number?:WaNumber){
  if(number?.token_secret_name)return numberTemplates(number);
  const key=process.env['WHATSAPP_API_KEY']??'';
  if(templateCache?.key===key&&templateCache.expires>Date.now())return templateCache.data;
  if(pendingTemplates?.key===key)return pendingTemplates.promise;
  if(templateCooldown>Date.now())throw new Error('Meta has temporarily limited WhatsApp template checks. Please wait a few minutes before trying again. No message was sent.');
  const promise=fetchTemplates().then(data=>{templateCache={key,expires:Date.now()+300000,data};return data;}).catch(error=>{if(error instanceof Error&&error.message.includes('80008')){templateCooldown=Date.now()+300000;throw new Error('Meta has temporarily limited WhatsApp template checks. Please wait a few minutes before trying again. No message was sent.');}throw error;}).finally(()=>{pendingTemplates=undefined;});
  pendingTemplates={key,promise};return promise;
}
export async function recoverWhatsApp(db:SupabaseClient<Database>){
  const pending=await db.from('whatsapp_webhook_events').select('delivery_id').is('processed_at',null).lte('retry_at',new Date().toISOString()).order('retry_at').limit(3);
  if(pending.error)throw pending.error;
  for(const e of pending.data){const r=await db.rpc('whatsapp_process_delivery',{_delivery_id:e.delivery_id});if(r.error){const saved=await db.from('whatsapp_webhook_events').update({processing_error:r.error.message,retry_at:new Date(Date.now()+300000).toISOString()}).eq('delivery_id',e.delivery_id);if(saved.error)throw saved.error;}}
  const r=await db.rpc('whatsapp_reconcile');if(r.error)throw r.error;
  const tagging=await db.from('whatsapp_webhook_events').select('delivery_id,payload').not('processed_at','is',null).is('tagged_at',null).lte('retry_at',new Date().toISOString()).order('retry_at').limit(3);if(tagging.error)throw tagging.error;
  const {tagWhatsAppNumber}=await import('./whatsapp-numbers.server');
  for(const e of tagging.data){try{await tagWhatsAppNumber(db,e.payload as Parameters<typeof tagWhatsAppNumber>[1]);const saved=await db.from('whatsapp_webhook_events').update({tagged_at:new Date().toISOString(),processing_error:null}).eq('delivery_id',e.delivery_id);if(saved.error)throw saved.error;}catch{const failed=await db.from('whatsapp_webhook_events').update({retry_at:new Date(Date.now()+300000).toISOString(),processing_error:'Number processing pending'}).eq('delivery_id',e.delivery_id);if(failed.error)throw failed.error;}}
  const {processFundingWhatsAppConfirmations}=await import('./funding-whatsapp-confirmation.server');await processFundingWhatsAppConfirmations(db);
}
/** Media lookup + bounded download through the gateway. The Meta URL is used once and never stored. */
export async function whatsappMediaDownload(mediaId:string,maxBytes:number,number?:WaNumber){
  if(number?.token_secret_name){
    const route=accountRoute(number);if(route.mode!=='direct')throw new Error('Invalid media account');
    const m=await numberGraph(number,`/${encodeURIComponent(mediaId)}`) as {url?:string;mime_type?:string;file_size?:number};
    const info={mime:(m.mime_type??'').split(';')[0]?.trim().toLowerCase()??'',size:Number(m.file_size??0)};
    if(!m.url||!info.size||info.size>maxBytes)return {...info,bytes:null};
    const url=new URL(m.url);if(url.protocol!=='https:'||!(url.hostname==='lookaside.fbsbx.com'||url.hostname.endsWith('.facebook.com')||url.hostname.endsWith('.fbcdn.net')))throw new Error('Invalid WhatsApp media host');
    const token=process.env[route.secretName];if(!token)throw new Error('Inbound token not configured');
    const r=await fetch(url,{headers:{Authorization:`Bearer ${token}`},redirect:'manual',signal:AbortSignal.timeout(4000)});
    if(!r.ok||!r.body)throw new Error(`WhatsApp media download [${r.status}]`);
    return {...info,bytes:await readBoundedMedia(r.body,maxBytes)};
  }
  const key=process.env['LOVABLE_API_KEY'];const connection=process.env['WHATSAPP_API_KEY'];
  if(!key||!connection)throw new Error('WhatsApp Business is not connected.');
  const h={Authorization:`Bearer ${key}`,'X-Connection-Api-Key':connection};
  const meta=await fetch(`https://connector-gateway.lovable.dev/whatsapp/media/${encodeURIComponent(mediaId)}`,{headers:h});
  if(!meta.ok)throw new Error(`WhatsApp media [${meta.status}]: ${await meta.text()}`);
  const m=await meta.json() as {url?:string;mime_type?:string;file_size?:number};
  const info={mime:(m.mime_type??'').split(';')[0]?.trim().toLowerCase()??'',size:Number(m.file_size??0)};
  if(!m.url||!info.size||info.size>maxBytes)return {...info,bytes:null};
  const r=await fetch('https://connector-gateway.lovable.dev/whatsapp/media_download',{headers:{...h,'X-WhatsApp-Media-URL':m.url}});
  if(!r.ok||!r.body)throw new Error(`WhatsApp media download [${r.status}]`);
  return {...info,bytes:await readBoundedMedia(r.body,maxBytes)};
}
async function readBoundedMedia(body:ReadableStream<Uint8Array>,maxBytes:number){
  const reader=body.getReader();const chunks:Uint8Array[]=[];let total=0;
  for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>maxBytes){await reader.cancel();return null;}chunks.push(value);}
  const bytes=new Uint8Array(total);let o=0;for(const c of chunks){bytes.set(c,o);o+=c.length;}
  return bytes;
}
