import {createFileRoute} from '@tanstack/react-router';
import {authenticateCronRequest} from '@/integrations/supabase/cron-auth';
export const Route=createFileRoute('/api/public/hooks/sms-followups')({server:{handlers:{POST:async({request})=>{
  const failure=await authenticateCronRequest(request);if(failure)return failure;
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  const {processSmsFollowups}=await import('@/lib/sms-followups.server');
  try{return Response.json(await processSmsFollowups(supabaseAdmin));}catch(error){console.error(error);return Response.json({error:'SMS follow-ups paused; check incoming messages and Twilio connection.'},{status:502});}
}}}});