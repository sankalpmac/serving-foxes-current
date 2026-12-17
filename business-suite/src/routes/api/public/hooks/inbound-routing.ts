import { createFileRoute } from '@tanstack/react-router';
import { authenticateCronRequest } from '@/integrations/supabase/cron-auth';
export const Route=createFileRoute('/api/public/hooks/inbound-routing')({server:{handlers:{POST:async({request})=>{
  const failure=await authenticateCronRequest(request);if(failure)return failure;
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  const {processInbound}=await import('@/lib/inbound.server');const {processMetaEvents}=await import('@/lib/meta-leads.server');
  try{const meta=await processMetaEvents(supabaseAdmin);const {processDirectorConfirmations}=await import('@/lib/director-confirm.server');let director={};try{director=await processDirectorConfirmations(supabaseAdmin);}catch(e){console.error('Director confirmation',e);}return Response.json({ok:true,...await processInbound(supabaseAdmin),meta:meta.processed,director});}catch(e){console.error('Inbound routing failed',e);return Response.json({ok:false},{status:500});}
}}}});