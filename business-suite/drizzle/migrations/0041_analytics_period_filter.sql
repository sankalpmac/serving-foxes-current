CREATE OR REPLACE FUNCTION public.marketing_analytics_period(p_start timestamptz, p_end timestamptz, p_timezone text DEFAULT 'UTC')
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE r jsonb;
BEGIN
 IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN RAISE EXCEPTION 'forbidden'; END IF;
 IF p_start IS NULL OR p_end IS NULL OR p_end <= p_start OR p_end - p_start > interval '32 days' THEN RAISE EXCEPTION 'Invalid analytics period'; END IF;
 WITH inventory AS MATERIALIZED (SELECT assigned_to, count(*) n FROM leads GROUP BY assigned_to),
 period_leads AS MATERIALIZED (SELECT assigned_to, last_call_outcome FROM leads WHERE assigned_to IS NOT NULL AND last_called_at >= p_start AND last_called_at < p_end AND last_call_outcome IS NOT NULL),
 daily AS MATERIALIZED (SELECT caller_id, to_char(created_at AT TIME ZONE p_timezone, 'YYYY-MM-DD') d, count(*) n FROM call_logs WHERE created_at >= p_start AND created_at < p_end GROUP BY 1,2)
 SELECT jsonb_build_object(
 'total_leads', (SELECT coalesce(sum(n),0) FROM inventory),
 'assigned_leads', (SELECT coalesce(sum(n),0) FROM inventory WHERE assigned_to IS NOT NULL),
 'outcomes', (SELECT coalesce(jsonb_object_agg(o,n),'{}'::jsonb) FROM (SELECT last_call_outcome o,count(*) n FROM period_leads GROUP BY 1) x),
 'callers', (SELECT coalesce(jsonb_agg(jsonb_build_object(
 'id',p.id,'name',coalesce(p.full_name,p.email),'email',p.email,
 'total',coalesce((SELECT n FROM inventory WHERE assigned_to=p.id),0),
 'statuses',jsonb_build_object('called',(SELECT count(*) FROM period_leads WHERE assigned_to=p.id)),
 'outcomes',(SELECT coalesce(jsonb_object_agg(o,n),'{}'::jsonb) FROM (SELECT last_call_outcome o,count(*) n FROM period_leads WHERE assigned_to=p.id GROUP BY 1) x),
 'days',(SELECT coalesce(jsonb_object_agg(d,n),'{}'::jsonb) FROM daily WHERE caller_id=p.id)
 ) ORDER BY coalesce(p.full_name,p.email)),'[]'::jsonb) FROM profiles p WHERE p.status='approved' AND (EXISTS(SELECT 1 FROM inventory WHERE assigned_to=p.id) OR EXISTS(SELECT 1 FROM daily WHERE caller_id=p.id)))
 ) INTO r;
 RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.marketing_analytics_period(timestamptz,timestamptz,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.marketing_analytics_period(timestamptz,timestamptz,text) TO authenticated, service_role;
CREATE INDEX IF NOT EXISTS leads_analytics_last_called_idx ON public.leads(last_called_at,assigned_to) WHERE last_call_outcome IS NOT NULL;