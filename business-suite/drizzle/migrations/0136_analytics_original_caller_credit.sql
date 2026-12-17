CREATE OR REPLACE FUNCTION public.marketing_analytics_period(p_start timestamptz, p_end timestamptz, p_timezone text DEFAULT 'UTC')
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public AS $$
DECLARE r jsonb;
BEGIN
 IF NOT public.can_view_analytics(auth.uid()) THEN RAISE EXCEPTION 'forbidden'; END IF;
 IF (p_start IS NULL) <> (p_end IS NULL) OR (p_start IS NOT NULL AND (p_end <= p_start OR p_end - p_start > interval '32 days')) THEN RAISE EXCEPTION 'Invalid analytics period'; END IF;
 WITH inventory AS MATERIALIZED (SELECT assigned_to, count(*) n FROM leads GROUP BY assigned_to),
 period_leads AS MATERIALIZED (SELECT assigned_to, last_call_outcome FROM leads WHERE assigned_to IS NOT NULL AND (p_start IS NULL OR (last_called_at >= p_start AND last_called_at < p_end)) AND last_call_outcome IS NOT NULL),
 calls AS MATERIALIZED (SELECT c.* FROM call_logs c WHERE p_start IS NULL OR (c.created_at >= p_start AND c.created_at < p_end)),
 caller_leads AS MATERIALIZED (SELECT DISTINCT ON (caller_id,lead_id) caller_id,lead_id,outcome FROM calls ORDER BY caller_id,lead_id,created_at DESC,id DESC),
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
 'outcomes',(SELECT coalesce(jsonb_object_agg(o,n),'{}'::jsonb) FROM (SELECT outcome o,count(*) n FROM caller_leads WHERE caller_id=p.id GROUP BY 1) x),
 'days',(SELECT coalesce(jsonb_object_agg(d,n),'{}'::jsonb) FROM daily WHERE caller_id=p.id)
 ) ORDER BY coalesce(p.full_name,p.email)),'[]'::jsonb) FROM profiles p WHERE p.status='approved' AND (EXISTS(SELECT 1 FROM inventory WHERE assigned_to=p.id) OR EXISTS(SELECT 1 FROM daily WHERE caller_id=p.id)))
 ) INTO r;
 RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.marketing_analytics_period(timestamptz,timestamptz,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.marketing_analytics_period(timestamptz,timestamptz,text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.analytics_caller_leads(p_caller uuid,p_stage text,p_start timestamptz,p_end timestamptz,p_limit integer DEFAULT 50)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=public AS $$
DECLARE r jsonb;
BEGIN
 IF NOT public.can_view_analytics(auth.uid()) THEN RAISE EXCEPTION 'forbidden'; END IF;
 IF p_stage NOT IN ('called','connected','interested') THEN RAISE EXCEPTION 'Invalid stage'; END IF;
 IF (p_start IS NULL) <> (p_end IS NULL) OR (p_start IS NOT NULL AND (p_end <= p_start OR p_end-p_start > interval '32 days')) THEN RAISE EXCEPTION 'Invalid analytics period'; END IF;
 WITH latest AS MATERIALIZED (
 SELECT DISTINCT ON(c.lead_id) c.lead_id,c.outcome,c.created_at FROM call_logs c WHERE c.caller_id=p_caller AND (p_start IS NULL OR (c.created_at>=p_start AND c.created_at<p_end)) ORDER BY c.lead_id,c.created_at DESC,c.id DESC
 ), matching AS MATERIALIZED (
 SELECT l.id,l.full_name,l.email,l.phone,l.company,l.job_title,l.website,l.source,l.status,l.notes,l.call_status,c.outcome AS last_call_outcome,c.created_at AS last_called_at,l.created_at,l.assigned_to FROM latest c JOIN leads l ON l.id=c.lead_id WHERE p_stage='called' OR (p_stage='connected' AND c.outcome IN ('interested','not interested','callback')) OR (p_stage='interested' AND c.outcome='interested')
 ) SELECT jsonb_build_object('count',(SELECT count(*) FROM matching),'rows',(SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) FROM (SELECT * FROM matching ORDER BY last_called_at DESC,id LIMIT greatest(1,least(coalesce(p_limit,50),500))) x)) INTO r;
 RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.analytics_caller_leads(uuid,text,timestamptz,timestamptz,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.analytics_caller_leads(uuid,text,timestamptz,timestamptz,integer) TO authenticated,service_role;