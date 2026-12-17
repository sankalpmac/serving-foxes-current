CREATE OR REPLACE FUNCTION public.parser_claim_batch(p_lease uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE state text; result jsonb;
BEGIN
 SELECT status INTO state FROM public.lead_parser_job WHERE id=1 FOR UPDATE;
 IF state<>'running' THEN RETURN jsonb_build_object('status',state,'rows','[]'::jsonb); END IF;
 UPDATE public.lead_parser_work SET status='pending',lease_id=NULL,lease_until=NULL WHERE status='processing' AND lease_until<now();
 IF (SELECT count(DISTINCT lease_id) FROM public.lead_parser_work WHERE status='processing')>=4 THEN RETURN jsonb_build_object('status','busy','rows','[]'::jsonb); END IF;
 WITH selected AS (SELECT w.lead_id FROM public.lead_parser_work w WHERE w.status='pending' AND w.attempts<3 AND NOT EXISTS(SELECT 1 FROM public.lead_parser_results r WHERE r.lead_id=w.lead_id) ORDER BY w.lead_id LIMIT 10 FOR UPDATE SKIP LOCKED), claimed AS (
 UPDATE public.lead_parser_work w SET status='processing',lease_id=p_lease,lease_until=now()+interval '15 minutes',attempts=attempts+1 FROM selected s WHERE w.lead_id=s.lead_id RETURNING w.lead_id)
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',l.id,'name',coalesce(nullif(l.company,''),l.full_name,''),'phone',coalesce(l.phone,''),'email',coalesce(l.email,''),'website',coalesce(l.website,''))), '[]'::jsonb) INTO result FROM claimed c JOIN public.leads l ON l.id=c.lead_id;
 IF jsonb_array_length(result)=0 AND NOT EXISTS(SELECT 1 FROM public.lead_parser_work WHERE status IN ('pending','processing')) THEN UPDATE public.lead_parser_job SET status='completed',updated_at=now() WHERE id=1; END IF;
 RETURN jsonb_build_object('status','running','rows',result);
END $function$;