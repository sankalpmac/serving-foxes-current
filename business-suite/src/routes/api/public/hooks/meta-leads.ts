import { createFileRoute } from '@tanstack/react-router';
import { timingSafeEqual } from 'node:crypto';
import { metaWebhookSchema } from '@/lib/meta-leads';
import { validMetaSignature } from '@/lib/meta-signature.server';
const notConnected=()=>Response.json({error:'Meta not connected'},{status:503});
export const Route=createFileRoute('/api/public/hooks/meta-leads')({server:{handlers:{
 GET:async({request})=>{
  const verify=process.env['META_VERIFY_TOKEN'];if(!verify||!process.env['META_APP_SECRET'])return notConnected();
  const u=new URL(request.url);const token=u.searchParams.get('hub.verify_token')??'';const challenge=u.searchParams.get('hub.challenge')??'';
  if(u.searchParams.get('hub.mode')!=='subscribe'||Buffer.byteLength(token)!==Buffer.byteLength(verify)||!timingSafeEqual(Buffer.from(token),Buffer.from(verify))||!/^[A-Za-z0-9_-]{1,200}$/.test(challenge))return new Response('Forbidden',{status:403});
  return new Response(challenge,{headers:{'Content-Type':'text/plain'}});
 },
 POST:async({request})=>{
  const secret=process.env['META_APP_SECRET'];if(!secret||!process.env['META_VERIFY_TOKEN'])return notConnected();
  if(Number(request.headers.get('content-length')??0)>262144)return new Response('Too large',{status:413});
  const raw=await request.text();if(raw.length>262144)return new Response('Too large',{status:413});
  if(!validMetaSignature(raw,request.headers.get('x-hub-signature-256'),secret))return new Response('Invalid signature',{status:401});
  let payload;try{payload=metaWebhookSchema.parse(JSON.parse(raw));}catch{return Response.json({error:'Invalid payload'},{status:400});}
  const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');
  const rows=payload.entry.flatMap(e=>e.changes.filter(c=>c.field==='leadgen'&&c.value.leadgen_id).map(c=>({leadgen_id:c.value.leadgen_id as string,raw_payload:{entry_id:e.id,change:c} as never,...(c.value.leadgen_id==='444444444444'?{is_test:true}:{})})));
  if(rows.length){const r=await db.from('meta_lead_events').upsert(rows,{onConflict:'leadgen_id',ignoreDuplicates:true});if(r.error)return new Response('Storage failed',{status:500});}
  try{const {processMetaEvents}=await import('@/lib/meta-leads.server');await processMetaEvents(db);}catch(e){console.error('Meta processing deferred',e);}
  return Response.json({ok:true,stored:rows.length});
 }}}});