CREATE TABLE public.voiso_calls (
  id text PRIMARY KEY,
  started_at timestamptz NOT NULL,
  ended_at timestamptz,
  subtype text,
  disposition text,
  end_reason text,
  voiso_user_id text,
  voiso_user_email text,
  to_number text,
  from_number text,
  phone_key text,
  talk_seconds numeric NOT NULL DEFAULT 0,
  overall_seconds numeric NOT NULL DEFAULT 0,
  ivr_seconds numeric NOT NULL DEFAULT 0,
  is_real boolean NOT NULL DEFAULT false,
  lead_id uuid,
  member_id uuid,
  credited_by text,
  synced_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.voiso_calls TO authenticated;
GRANT ALL ON public.voiso_calls TO service_role;
ALTER TABLE public.voiso_calls ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own or managers read voiso calls" ON public.voiso_calls FOR SELECT TO authenticated
  USING (member_id = auth.uid() OR public.is_manager(auth.uid()) OR public.can_view_analytics(auth.uid()));
CREATE INDEX voiso_calls_member_started_idx ON public.voiso_calls (member_id, started_at);
CREATE INDEX voiso_calls_started_idx ON public.voiso_calls (started_at DESC);
CREATE INDEX IF NOT EXISTS call_logs_lead_created_idx ON public.call_logs (lead_id, created_at);

CREATE TABLE public.voiso_sync_state (
  id text PRIMARY KEY DEFAULT 'main',
  last_started_at timestamptz,
  last_checked_at timestamptz,
  last_error text,
  calls_synced integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.voiso_sync_state TO authenticated;
GRANT ALL ON public.voiso_sync_state TO service_role;
ALTER TABLE public.voiso_sync_state ENABLE ROW LEVEL SECURITY;
CREATE POLICY "managers read voiso sync state" ON public.voiso_sync_state FOR SELECT TO authenticated
  USING (public.is_manager(auth.uid()));

-- Credit each Voiso call to a member: first the member who logged an outcome on the
-- called number's lead around the call time, otherwise the member linked to the Voiso login.
CREATE OR REPLACE FUNCTION public.voiso_attribute_calls(p_since timestamptz)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE n integer;
BEGIN
  WITH m AS (
    SELECT v.id, o.lead_id AS o_lead, o.caller_id AS o_member, lg.member AS l_member,
      (SELECT l.id FROM public.leads l
        WHERE v.phone_key IS NOT NULL AND public.norm_phone(l.phone) = v.phone_key
        ORDER BY (l.assigned_to IS NOT DISTINCT FROM coalesce(o.caller_id, lg.member)) DESC,
                 (l.assigned_to IS NOT NULL) DESC, l.created_at
        LIMIT 1) AS any_lead
    FROM public.voiso_calls v
    LEFT JOIN LATERAL (
      SELECT c.lead_id, c.caller_id FROM public.call_logs c
      JOIN public.leads l ON l.id = c.lead_id
      WHERE v.phone_key IS NOT NULL AND public.norm_phone(l.phone) = v.phone_key
        AND c.created_at BETWEEN v.started_at - interval '2 minutes' AND v.started_at + interval '60 minutes'
      ORDER BY abs(extract(epoch FROM c.created_at - v.started_at))
      LIMIT 1
    ) o ON true
    LEFT JOIN LATERAL (
      SELECT p.id AS member FROM public.profiles p
      WHERE p.status = 'approved'
        AND (p.voiso_user_id = v.voiso_user_id OR lower(p.email) = lower(v.voiso_user_email))
      ORDER BY (p.voiso_user_id = v.voiso_user_id) DESC, p.created_at
      LIMIT 1
    ) lg ON true
    WHERE v.started_at >= p_since
  )
  UPDATE public.voiso_calls v
  SET member_id = coalesce(m.o_member, m.l_member),
      lead_id = coalesce(m.o_lead, m.any_lead),
      credited_by = CASE WHEN m.o_member IS NOT NULL THEN 'outcome'
                         WHEN m.l_member IS NOT NULL THEN 'login' END
  FROM m WHERE m.id = v.id;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.voiso_attribute_calls(timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.voiso_attribute_calls(timestamptz) TO service_role;

CREATE OR REPLACE FUNCTION public.member_performance(p_user uuid, p_tz text DEFAULT 'UTC'::text)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE r jsonb; tgt int; ds timestamptz;
BEGIN
  IF auth.uid() IS NULL OR (auth.uid() <> p_user AND NOT public.is_manager(auth.uid())) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;
  ds := (date_trunc('day', now() AT TIME ZONE p_tz)) AT TIME ZONE p_tz;
  SELECT coalesce(
    (SELECT daily_interested FROM performance_targets WHERE user_id = p_user),
    (SELECT daily_interested FROM performance_targets WHERE user_id IS NULL), 10) INTO tgt;
  WITH l AS (
    SELECT call_status, last_call_outcome, last_called_at, follow_up_at FROM leads WHERE assigned_to = p_user
  ), ls AS (
    SELECT count(*) assigned,
      count(*) FILTER (WHERE last_called_at IS NOT NULL OR last_call_outcome IS NOT NULL) called,
      count(*) FILTER (WHERE last_call_outcome IN ('interested','not interested','callback')) connected,
      count(*) FILTER (WHERE last_call_outcome = 'interested') interested,
      count(*) FILTER (WHERE last_call_outcome = 'callback') callbacks,
      count(*) FILTER (WHERE follow_up_at < ds + interval '1 day') followups_due,
      count(*) FILTER (WHERE follow_up_at < ds) followups_overdue,
      count(*) FILTER (WHERE last_called_at IS NULL AND last_call_outcome IS NULL) to_call
    FROM l
  ), c AS (
    SELECT lead_id, outcome, (created_at AT TIME ZONE p_tz)::date d, duration_seconds
    FROM call_logs WHERE caller_id = p_user
  ), vc AS (
    SELECT is_real, talk_seconds, (started_at AT TIME ZONE p_tz)::date d
    FROM voiso_calls WHERE member_id = p_user AND subtype IN ('outbound','click_to_call')
  )
  SELECT jsonb_build_object(
    'target', tgt,
    'assigned', ls.assigned, 'called', ls.called, 'connected', ls.connected,
    'interested', ls.interested, 'callbacks', ls.callbacks, 'to_call', ls.to_call,
    'followups_due', ls.followups_due, 'followups_overdue', ls.followups_overdue,
    'attempts', (SELECT count(*) FROM c),
    'talk_seconds', (SELECT coalesce(sum(duration_seconds),0) FROM c),
    'outcomes', coalesce((SELECT jsonb_object_agg(outcome, n) FROM (SELECT outcome, count(*) n FROM c GROUP BY 1) x), '{}'::jsonb),
    'days', coalesce((SELECT jsonb_object_agg(d::text, n) FROM (SELECT d, count(*) n FROM c GROUP BY 1) x), '{}'::jsonb),
    'interested_days', coalesce((SELECT jsonb_object_agg(d::text, n) FROM (SELECT d, count(DISTINCT lead_id) n FROM c WHERE outcome = 'interested' GROUP BY 1) x), '{}'::jsonb),
    'connected_days', coalesce((SELECT jsonb_object_agg(d::text, n) FROM (SELECT d, count(*) n FROM c WHERE outcome IN ('interested','not interested','callback') GROUP BY 1) x), '{}'::jsonb),
    'voiso_dialed', (SELECT count(*) FROM vc),
    'voiso_real', (SELECT count(*) FROM vc WHERE is_real),
    'voiso_real_talk_seconds', (SELECT coalesce(sum(talk_seconds),0) FROM vc WHERE is_real),
    'real_days', coalesce((SELECT jsonb_object_agg(d::text, n) FROM (SELECT d, count(*) n FROM vc WHERE is_real GROUP BY 1) x), '{}'::jsonb),
    'dialed_days', coalesce((SELECT jsonb_object_agg(d::text, n) FROM (SELECT d, count(*) n FROM vc GROUP BY 1) x), '{}'::jsonb),
    'voiso_synced_at', (SELECT last_checked_at FROM voiso_sync_state WHERE id = 'main')
  ) INTO r FROM ls;
  RETURN r;
END $function$;

-- A new Interested or Callback outcome must come with a call-back date.
CREATE OR REPLACE FUNCTION public.require_callback_date()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF NEW.call_status = 'called'
     AND NEW.last_called_at IS DISTINCT FROM OLD.last_called_at
     AND NEW.last_call_outcome IN ('interested', 'callback')
     AND NEW.follow_up_at IS NULL THEN
    RAISE EXCEPTION 'Pick a call-back date for Interested or Callback leads.';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER leads_require_callback_date BEFORE UPDATE ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.require_callback_date();