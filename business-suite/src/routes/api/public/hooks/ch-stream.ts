import { createFileRoute } from '@tanstack/react-router';
import { authenticateCronRequest } from '@/integrations/supabase/cron-auth';
export const Route = createFileRoute('/api/public/hooks/ch-stream')({server:{handlers:{POST:async({request})=>{
  const failure=await authenticateCronRequest(request);if(failure)return failure;
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  const {streamCompanies}=await import('@/lib/companies-house.server');
  try{return Response.json({ok:true,...await streamCompanies(supabaseAdmin,process.env['CH_STREAM_KEY'])});}
  catch(e){return Response.json({ok:false,error:e instanceof Error?e.message:'Stream failed'},{status:502});}
}}}});