CREATE TABLE public.performance_targets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  daily_interested integer NOT NULL DEFAULT 10,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.performance_targets TO authenticated;
GRANT ALL ON public.performance_targets TO service_role;
ALTER TABLE public.performance_targets ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX performance_targets_user_uidx ON public.performance_targets (user_id) WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX performance_targets_default_uidx ON public.performance_targets ((true)) WHERE user_id IS NULL;
CREATE POLICY "admin manages targets" ON public.performance_targets FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "member reads own or default target" ON public.performance_targets FOR SELECT TO authenticated
  USING (user_id IS NULL OR user_id = auth.uid());
INSERT INTO public.performance_targets (user_id, daily_interested) VALUES (NULL, 10);

CREATE INDEX IF NOT EXISTS call_logs_caller_outcome_idx ON public.call_logs (caller_id, outcome, created_at);

CREATE OR REPLACE FUNCTION public.member_performance(p_user uuid, p_tz text DEFAULT 'UTC')
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE r jsonb; tgt int;
BEGIN
  IF auth.uid() IS NULL OR (auth.uid() <> p_user AND NOT public.has_role(auth.uid(), 'admin')) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;
  SELECT coalesce(
    (SELECT daily_interested FROM performance_targets WHERE user_id = p_user),
    (SELECT daily_interested FROM performance_targets WHERE user_id IS NULL), 10) INTO tgt;
  WITH l AS (
    SELECT call_status, last_call_outcome, last_called_at FROM leads WHERE assigned_to = p_user
  ), ls AS (
    SELECT count(*) assigned,
      count(*) FILTER (WHERE last_called_at IS NOT NULL OR last_call_outcome IS NOT NULL) called,
      count(*) FILTER (WHERE last_call_outcome IN ('interested','not interested','callback')) connected,
      count(*) FILTER (WHERE last_call_outcome = 'interested') interested,
      count(*) FILTER (WHERE last_call_outcome = 'callback') callbacks,
      count(*) FILTER (WHERE last_called_at IS NULL AND last_call_outcome IS NULL) to_call
    FROM l
  ), c AS (
    SELECT lead_id, outcome, (created_at AT TIME ZONE p_tz)::date d, duration_seconds
    FROM call_logs WHERE caller_id = p_user
  )
  SELECT jsonb_build_object(
    'target', tgt,
    'assigned', ls.assigned, 'called', ls.called, 'connected', ls.connected,
    'interested', ls.interested, 'callbacks', ls.callbacks, 'to_call', ls.to_call,
    'attempts', (SELECT count(*) FROM c),
    'talk_seconds', (SELECT coalesce(sum(duration_seconds),0) FROM c),
    'outcomes', coalesce((SELECT jsonb_object_agg(outcome, n) FROM (SELECT outcome, count(*) n FROM c GROUP BY 1) x), '{}'::jsonb),
    'days', coalesce((SELECT jsonb_object_agg(d::text, n) FROM (SELECT d, count(*) n FROM c GROUP BY 1) x), '{}'::jsonb),
    'interested_days', coalesce((SELECT jsonb_object_agg(d::text, n) FROM (SELECT d, count(DISTINCT lead_id) n FROM c WHERE outcome = 'interested' GROUP BY 1) x), '{}'::jsonb),
    'connected_days', coalesce((SELECT jsonb_object_agg(d::text, n) FROM (SELECT d, count(*) n FROM c WHERE outcome IN ('interested','not interested','callback') GROUP BY 1) x), '{}'::jsonb)
  ) INTO r FROM ls;
  RETURN r;
END $$;
GRANT EXECUTE ON FUNCTION public.member_performance(uuid, text) TO authenticated;