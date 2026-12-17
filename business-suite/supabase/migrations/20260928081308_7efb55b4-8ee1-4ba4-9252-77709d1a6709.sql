CREATE OR REPLACE FUNCTION public.marketing_analytics()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE r jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
  SELECT jsonb_build_object(
    'total_leads', (SELECT count(*) FROM leads),
    'assigned_leads', (SELECT count(*) FROM leads WHERE assigned_to IS NOT NULL),
    'outcomes', (SELECT coalesce(jsonb_object_agg(o, c), '{}') FROM (SELECT coalesce(last_call_outcome,'not called yet') o, count(*) c FROM leads WHERE assigned_to IS NOT NULL GROUP BY 1) x),
    'callers', (SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', coalesce(p.full_name, p.email), 'email', p.email,
        'total', (SELECT count(*) FROM leads l WHERE l.assigned_to = p.id),
        'statuses', (SELECT coalesce(jsonb_object_agg(s, c), '{}') FROM (SELECT coalesce(l.call_status,'not_called') s, count(*) c FROM leads l WHERE l.assigned_to = p.id GROUP BY 1) y),
        'outcomes', (SELECT coalesce(jsonb_object_agg(o, c), '{}') FROM (SELECT l.last_call_outcome o, count(*) c FROM leads l WHERE l.assigned_to = p.id AND l.last_call_outcome IS NOT NULL GROUP BY 1) z),
        'days', (SELECT coalesce(jsonb_object_agg(d, c), '{}') FROM (SELECT to_char(cl.created_at::date,'YYYY-MM-DD') d, count(*) c FROM call_logs cl WHERE cl.caller_id = p.id AND cl.created_at > now() - interval '371 days' GROUP BY 1) w)
      ) ORDER BY coalesce(p.full_name, p.email)), '[]')
      FROM profiles p
      WHERE p.status = 'approved' AND (EXISTS (SELECT 1 FROM leads l WHERE l.assigned_to = p.id) OR EXISTS (SELECT 1 FROM call_logs cl WHERE cl.caller_id = p.id)))
  ) INTO r;
  RETURN r;
END $$;
REVOKE EXECUTE ON FUNCTION public.marketing_analytics() FROM anon, public;
GRANT EXECUTE ON FUNCTION public.marketing_analytics() TO authenticated;
CREATE INDEX IF NOT EXISTS call_logs_caller_created_idx ON public.call_logs (caller_id, created_at);
CREATE INDEX IF NOT EXISTS leads_assigned_to_idx ON public.leads (assigned_to);