import { createFileRoute } from '@tanstack/react-router';
import { verifyWebhookRequest } from '@lovable.dev/webhooks-js';
import { recoverWhatsApp } from '@/lib/whatsapp.server';
export const Route=createFileRoute('/api/public/whatsapp/webhook')({server:{handlers:{GET:async({request})=>{
  const u=new URL(request.url);const verify=process.env['META_VERIFY_TOKEN'];const token=u.searchParams.get('hub.verify_token');const challenge=u.searchParams.get('hub.challenge');
  if(!verify)return new Response('Not configured',{status:503});
  const {timingSafeEqual}=await import('node:crypto');
  if(u.searchParams.get('hub.mode')!=='subscribe'||!token||Buffer.byteLength(token)!==Buffer.byteLength(verify)||!timingSafeEqual(Buffer.from(token),Buffer.from(verify))||!challenge||!/^[A-Za-z0-9_-]{1,200}$/.test(challenge))return new Response('Forbidden',{status:403});
  return new Response(challenge);
},POST:async({request})=>{
  if(!request.headers.has('X-Lovable-Delivery')){
    let events;try{const {verifyDirectWhatsApp}=await import('@/lib/whatsapp-webhook.server');events=await verifyDirectWhatsApp(request);}catch{return new Response('Invalid signature or payload',{status:401});}
    const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');
    try{const {storeWhatsAppDelivery}=await import('@/lib/whatsapp-webhook.server');for(const e of events)await storeWhatsAppDelivery(db,e.delivery,e.event,e.payload);await recoverWhatsApp(db);return Response.json({ok:true});}catch{return new Response('Processing pending',{status:500});}
  }
  const secret=process.env['WHATSAPP_API_KEY'];if(!secret)return new Response('WhatsApp not configured',{status:503});
  let verified;try{verified=await verifyWebhookRequest({req:request,secret,maxBodyBytes:4*1024*1024});}catch{return new Response('Invalid signature',{status:401});}
  const delivery=request.headers.get('X-Lovable-Delivery')?.trim();const event=request.headers.get('X-Lovable-Event')?.trim();if(!delivery||!event)return new Response('Missing delivery headers',{status:400});
  const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');
  const saved=await db.from('whatsapp_webhook_events').upsert({delivery_id:delivery,event,payload:JSON.parse(verified.body)},{onConflict:'delivery_id',ignoreDuplicates:true});if(saved.error)return new Response(saved.error.message,{status:500});
  const processed=await db.rpc('whatsapp_process_delivery',{_delivery_id:delivery});if(processed.error){const r=await db.from('whatsapp_webhook_events').update({processing_error:processed.error.message,retry_at:new Date(Date.now()+300000).toISOString()}).eq('delivery_id',delivery);return new Response(r.error?.message??processed.error.message,{status:500});}
  try{await recoverWhatsApp(db);}catch(e){console.error('WhatsApp recovery',e);return new Response('Recovery pending',{status:500});}
  try{const {storeWhatsAppDelivery}=await import('@/lib/whatsapp-webhook.server');await storeWhatsAppDelivery(db,delivery,event,JSON.parse(verified.body));}catch{return new Response('Number processing pending',{status:500});}
  return Response.json({ok:true});
}}}});