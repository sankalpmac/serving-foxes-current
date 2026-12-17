import { createFileRoute } from '@tanstack/react-router';
import { authenticateCronRequest } from '@/integrations/supabase/cron-auth';
export const Route = createFileRoute('/api/public/hooks/ch-directors')({server:{handlers:{POST:async({request})=>{
  const failure=await authenticateCronRequest(request);if(failure)return failure;
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  const {companyDirectors}=await import('@/lib/companies-house.server');
  try{return Response.json({ok:true,...await companyDirectors(supabaseAdmin,process.env['CH_REST_KEY'])});}
  catch(e){return Response.json({ok:false,error:e instanceof Error?e.message:'Directors check failed'},{status:502});}
}}}});