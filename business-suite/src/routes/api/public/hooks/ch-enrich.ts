import { createFileRoute } from '@tanstack/react-router';
import { authenticateCronRequest } from '@/integrations/supabase/cron-auth';
export const Route = createFileRoute('/api/public/hooks/ch-enrich')({server:{handlers:{POST:async({request})=>{
  const failure=await authenticateCronRequest(request);if(failure)return failure;
  const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
  const {enrichCompanies,firecrawlClient}=await import('@/lib/companies-house.server');
  try{
    const settings=await supabaseAdmin.from('ch_feed_settings').select('enabled').eq('id',1).maybeSingle();
    if(settings.error)throw settings.error;
    if(!settings.data?.enabled)return Response.json({ok:true,skipped:true});
    return Response.json({ok:true,...await enrichCompanies(supabaseAdmin,firecrawlClient(process.env['LOVABLE_API_KEY'],process.env['FIRECRAWL_API_KEY']),process.env['CH_REST_KEY'])});
  }catch(e){return Response.json({ok:false,error:e instanceof Error?e.message:'Enrichment failed'},{status:502});}
}}}});