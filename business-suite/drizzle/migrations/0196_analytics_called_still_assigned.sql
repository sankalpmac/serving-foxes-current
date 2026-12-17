CREATE OR REPLACE FUNCTION public.marketing_analytics_period(p_start timestamp with time zone, p_end timestamp with time zone, p_timezone text DEFAULT 'UTC'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE r jsonb;
BEGIN
 IF NOT public.can_view_analytics(auth.uid()) THEN RAISE EXCEPTION 'forbidden'; END IF;
 IF (p_start IS NULL) <> (p_end IS NULL) OR (p_start IS NOT NULL AND (p_end <= p_start OR p_end - p_start > interval '32 days')) THEN RAISE EXCEPTION 'Invalid analytics period'; END IF;
 WITH inventory AS MATERIALIZED (SELECT assigned_to, count(*) n FROM leads GROUP BY assigned_to),
 period_leads AS MATERIALIZED (SELECT assigned_to, last_call_outcome FROM leads WHERE assigned_to IS NOT NULL AND (p_start IS NULL OR (last_called_at >= p_start AND last_called_at < p_end)) AND last_call_outcome IS NOT NULL),
 calls AS MATERIALIZED (SELECT c.* FROM call_logs c WHERE p_start IS NULL OR (c.created_at >= p_start AND c.created_at < p_end)),
 caller_leads AS MATERIALIZED (SELECT DISTINCT ON (caller_id,lead_id) caller_id,lead_id,outcome FROM calls ORDER BY caller_id,lead_id,created_at DESC,id DESC),
 still_assigned AS MATERIALIZED (SELECT cl.caller_id, count(*) n FROM caller_leads cl JOIN leads l ON l.id=cl.lead_id AND l.assigned_to=cl.caller_id GROUP BY cl.caller_id),
 daily AS MATERIALIZED (SELECT caller_id,to_char(created_at AT TIME ZONE p_timezone,'YYYY-MM-DD') d,count(*) n FROM calls GROUP BY 1,2)
 SELECT jsonb_build_object(
 'total_leads',(SELECT coalesce(sum(n),0) FROM inventory),
 'assigned_leads',(SELECT coalesce(sum(n),0) FROM inventory WHERE assigned_to IS NOT NULL),
 'outcomes',(SELECT coalesce(jsonb_object_agg(o,n),'{}'::jsonb) FROM (SELECT last_call_outcome o,count(*) n FROM period_leads GROUP BY 1) x),
 'callers',(SELECT coalesce(jsonb_agg(jsonb_build_object(
 'id',p.id,'name',coalesce(p.full_name,p.email),'email',p.email,
 'total',coalesce((SELECT n FROM inventory WHERE assigned_to=p.id),0),
 'statuses',jsonb_build_object('called',(SELECT count(*) FROM caller_leads WHERE caller_id=p.id)),
 'called_by_caller',(SELECT count(*) FROM caller_leads WHERE caller_id=p.id),
 'called_still_assigned',coalesce((SELECT n FROM still_assigned WHERE caller_id=p.id),0),
 'outcomes',(SELECT coalesce(jsonb_object_agg(o,n),'{}'::jsonb) FROM (SELECT outcome o,count(*) n FROM caller_leads WHERE caller_id=p.id GROUP BY 1) x),
 'days',(SELECT coalesce(jsonb_object_agg(d,n),'{}'::jsonb) FROM daily WHERE caller_id=p.id)
 ) ORDER BY coalesce(p.full_name,p.email)),'[]'::jsonb) FROM profiles p WHERE p.status='approved' AND (EXISTS(SELECT 1 FROM inventory WHERE assigned_to=p.id) OR EXISTS(SELECT 1 FROM daily WHERE caller_id=p.id)))
 ) INTO r;
 RETURN r;
END $function$;