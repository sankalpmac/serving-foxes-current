import { createFileRoute } from '@tanstack/react-router';
import { authenticateCronRequest } from '@/integrations/supabase/cron-auth';
export const Route=createFileRoute('/api/public/hooks/follow-up-engine')({server:{handlers:{POST:async({request})=>{
  const failure=await authenticateCronRequest(request);if(failure)return failure;
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  const {processFollowUpEngine}=await import('@/lib/follow-up-engine.server');
  try{const engine=await processFollowUpEngine(supabaseAdmin);let channelResults=0;try{const {processChannelResults}=await import('@/lib/prospect-channel-results.server');channelResults=(await processChannelResults(supabaseAdmin)).results;}catch(error){console.error('Channel results failed',error);}return Response.json({ok:true,...engine,channelResults});}catch(error){console.error('Follow-up engine failed',error);return Response.json({ok:false},{status:500});}
}}}});