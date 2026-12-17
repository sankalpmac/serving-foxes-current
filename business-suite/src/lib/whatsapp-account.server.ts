import type { WaNumber } from './whatsapp-sender';
import type { WhatsAppTemplate } from './whatsapp';
import { accountRoute, servingFoxesName } from './whatsapp-account';
const GRAPH='https://graph.facebook.com/v25.0';
/** Only explicit per-number raw Meta tokens use Graph. Gateway keys never enter this path. */
export async function numberGraph(n:WaNumber,path:string,body?:unknown){
  const route=accountRoute(n);if(route.mode!=='direct')throw new Error('This number uses the existing WhatsApp connection.');
  const token=process.env[route.secretName];if(!token)throw new Error('Inbound WhatsApp number not connected: save WHATSAPP_INBOUND_ACCESS_TOKEN in Secrets.');
  if(!/^\/[a-zA-Z0-9_/?=&%.\-]+$/.test(path))throw new Error('Invalid Meta request path.');
  const r=await fetch(`${GRAPH}${path}`,{method:body?'POST':'GET',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},redirect:'manual',signal:AbortSignal.timeout(4000),...(body?{body:JSON.stringify(body)}:{})});
  if(!r.ok){const text=await r.text(); // Never expose credentials echoed by an upstream error.
    const safe=text.split(token).join('[redacted]');throw new Error(`WhatsApp [${r.status}]: ${safe}`);}
  return await r.json() as Record<string,unknown>;
}
export async function numberTemplates(n:WaNumber){
  const route=accountRoute(n);if(route.mode!=='direct')throw new Error('Number uses gateway.');
  const all:WhatsAppTemplate[]=[];let after='';
  for(let i=0;i<5;i++){const r=await numberGraph(n,`/${route.wabaId}/message_templates?limit=100${after?`&after=${encodeURIComponent(after)}`:''}`);all.push(...((r['data']??[]) as WhatsAppTemplate[]));const paging=r['paging'] as {next?:string;cursors?:{after?:string}}|undefined;if(!paging?.next)return all;after=paging.cursors?.after??'';if(!after)throw new Error('Incomplete inbound template lookup.');}
  throw new Error('Inbound account has too many templates for a complete check.');
}
export async function directNumberHealth(n:WaNumber){
  const route=accountRoute(n);if(route.mode!=='direct')throw new Error('Number uses gateway.');
  const phone=await numberGraph(n,`/${route.phoneId}?fields=id,verified_name,quality_rating,status,display_phone_number`);
  let belongs=false;let after='';for(let i=0;i<5;i++){const r=await numberGraph(n,`/${route.wabaId}/phone_numbers?fields=id&limit=100${after?`&after=${encodeURIComponent(after)}`:''}`);if(((r['data']??[]) as {id:string}[]).some(p=>p.id===route.phoneId)){belongs=true;break;}const p=r['paging'] as {next?:string;cursors?:{after?:string}}|undefined;if(!p?.next)break;after=p.cursors?.after??'';if(!after)break;}
  const [app,subscriptions]=await Promise.all([numberGraph(n,'/app?fields=id'),numberGraph(n,`/${route.wabaId}/subscribed_apps?limit=100`)]);
  const subscribed=!!app['id']&&((subscriptions['data']??[]) as {id?:string;whatsapp_business_api_data?:{id?:string}}[]).some(a=>(a.whatsapp_business_api_data?.id??a.id)===app['id']);
  const name=String(phone['verified_name']??'');
  return {tokenValid:true,connected:belongs&&phone['id']===route.phoneId&&phone['status']==='CONNECTED',phoneId:String(phone['id']??''),quality:String(phone['quality_rating']??'Unknown'),displayName:name,nameMatches:servingFoxesName(name),subscribed,belongs};
}
export async function loadWhatsAppNumber(id:string){
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');const r=await supabaseAdmin.from('whatsapp_numbers').select('*').eq('id',id).single();if(r.error)throw r.error;return r.data;
}