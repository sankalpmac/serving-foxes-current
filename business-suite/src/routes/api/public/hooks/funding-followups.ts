import { createFileRoute } from '@tanstack/react-router';
import { authenticateCronRequest } from '@/integrations/supabase/cron-auth';
export const Route=createFileRoute('/api/public/hooks/funding-followups')({server:{handlers:{POST:async({request})=>{
 const failure=await authenticateCronRequest(request);if(failure)return failure;
 const key=process.env['LOVABLE_API_KEY'];if(!key)return Response.json({error:'Email not configured'},{status:500});
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
 const {syncLeadEmailReplies}=await import('@/lib/lead-email-replies.server');
 const {processFundingFollowups}=await import('@/lib/funding-followups.server');
 const {processWhatsAppSequence}=await import('@/lib/whatsapp-sequence.server');
 const {processFundingWhatsAppConfirmations}=await import('@/lib/funding-whatsapp-confirmation.server');
 const results=await Promise.allSettled([(async()=>{await processFundingWhatsAppConfirmations(supabaseAdmin);return processWhatsAppSequence(supabaseAdmin);})(),(async()=>{await syncLeadEmailReplies(supabaseAdmin,key);return processFundingFollowups(supabaseAdmin,key);})()]);
 for(const result of results)if(result.status==='rejected')console.error(result.reason);
 return Response.json({whatsapp:results[0]?.status==='fulfilled'?results[0].value:{error:'WhatsApp follow-ups paused'},email:results[1]?.status==='fulfilled'?results[1].value:{error:'Email follow-ups paused'}},{status:results.some(r=>r.status==='rejected')?500:200});
}}}});