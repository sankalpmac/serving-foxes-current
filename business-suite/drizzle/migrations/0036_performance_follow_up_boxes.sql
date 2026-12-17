CREATE INDEX IF NOT EXISTS lead_events_followup_idx
  ON public.lead_events (type, lead_id, created_at)
  WHERE type IN ('follow_up_set', 'follow_up_done');

-- One row per completed follow-up: a scheduled follow-up is done by the first
-- call logged on that lead, or a "Mark done", before it was rescheduled.
CREATE OR REPLACE FUNCTION public.followups_done_by(p_user uuid)
RETURNS TABLE (lead_id uuid, done_at timestamptz, scheduled_for text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  WITH s AS (
    SELECT e.lead_id, e.created_at, e.detail,
      lead(e.created_at) OVER (PARTITION BY e.lead_id ORDER BY e.created_at) AS next_set
    FROM public.lead_events e
    WHERE e.type = 'follow_up_set'
  )
  SELECT s.lead_id, x.at, s.detail
  FROM s
  CROSS JOIN LATERAL (
    SELECT u.actor, u.at FROM (
      SELECT c.caller_id AS actor, c.created_at AS at
      FROM public.call_logs c
      WHERE c.lead_id = s.lead_id AND c.created_at > s.created_at
      UNION ALL
      SELECT d.actor_id, d.created_at
      FROM public.lead_events d
      WHERE d.lead_id = s.lead_id AND d.type = 'follow_up_done' AND d.created_at > s.created_at
    ) u
    WHERE s.next_set IS NULL OR u.at < s.next_set
    ORDER BY u.at
    LIMIT 1
  ) x
  WHERE x.actor = p_user
$$;
REVOKE ALL ON FUNCTION public.followups_done_by(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.followups_done_by(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.member_performance(p_user uuid, p_tz text DEFAULT 'UTC'::text)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE r jsonb; tgt int; ds timestamptz; done_all int; done_today int;
BEGIN
  IF auth.uid() IS NULL OR (auth.uid() <> p_user AND NOT public.is_manager(auth.uid())) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;
  ds := (date_trunc('day', now() AT TIME ZONE p_tz)) AT TIME ZONE p_tz;
  SELECT coalesce(
    (SELECT daily_interested FROM performance_targets WHERE user_id = p_user),
    (SELECT daily_interested FROM performance_targets WHERE user_id IS NULL), 10) INTO tgt;
  SELECT count(*), count(*) FILTER (WHERE done_at >= ds) INTO done_all, done_today
  FROM public.followups_done_by(p_user);
  WITH l AS (
    SELECT call_status, last_call_outcome, last_called_at, follow_up_at FROM leads WHERE assigned_to = p_user
  ), ls AS (
    SELECT count(*) assigned,
      count(*) FILTER (WHERE last_called_at IS NOT NULL OR last_call_outcome IS NOT NULL) called,
      count(*) FILTER (WHERE last_call_outcome IN ('interested','not interested','callback')) connected,
      count(*) FILTER (WHERE last_call_outcome = 'interested') interested,
      count(*) FILTER (WHERE last_call_outcome = 'callback') callbacks,
      count(*) FILTER (WHERE follow_up_at < ds + interval '1 day') followups_due,
      count(*) FILTER (WHERE follow_up_at >= ds) followups_scheduled,
      count(*) FILTER (WHERE follow_up_at >= ds AND follow_up_at < ds + interval '1 day') followups_due_today,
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
    'followups_scheduled', ls.followups_scheduled, 'followups_due_today', ls.followups_due_today,
    'followups_done', done_all, 'followups_done_today', done_today,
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

-- Leads behind the Performance follow-up boxes: done, scheduled (today onward) or overdue.
CREATE OR REPLACE FUNCTION public.member_followup_leads(
  p_user uuid, p_kind text, p_tz text DEFAULT 'UTC', p_limit int DEFAULT 50
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE ds timestamptz; total int; rows jsonb; lim int := least(greatest(coalesce(p_limit, 50), 1), 1000);
BEGIN
  IF auth.uid() IS NULL OR (auth.uid() <> p_user AND NOT public.is_manager(auth.uid())) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;
  IF p_kind NOT IN ('done', 'scheduled', 'overdue') THEN
    RAISE EXCEPTION 'Unknown follow-up list';
  END IF;
  ds := (date_trunc('day', now() AT TIME ZONE p_tz)) AT TIME ZONE p_tz;

  IF p_kind = 'done' THEN
    SELECT count(*) INTO total FROM public.followups_done_by(p_user);
    SELECT coalesce(jsonb_agg(x ORDER BY x.done_at DESC), '[]'::jsonb) INTO rows FROM (
      SELECT l.id, l.full_name, l.email, l.phone, l.company, l.job_title, l.website, l.source, l.status,
        l.notes, l.call_status, l.last_call_outcome, l.created_at, l.follow_up_at, l.follow_up_note,
        d.done_at, d.scheduled_for
      FROM public.followups_done_by(p_user) d
      JOIN public.leads l ON l.id = d.lead_id
      ORDER BY d.done_at DESC
      LIMIT lim
    ) x;
  ELSE
    SELECT count(*) INTO total FROM public.leads l
    WHERE l.assigned_to = p_user
      AND ((p_kind = 'scheduled' AND l.follow_up_at >= ds) OR (p_kind = 'overdue' AND l.follow_up_at < ds));
    SELECT coalesce(jsonb_agg(x ORDER BY x.follow_up_at), '[]'::jsonb) INTO rows FROM (
      SELECT l.id, l.full_name, l.email, l.phone, l.company, l.job_title, l.website, l.source, l.status,
        l.notes, l.call_status, l.last_call_outcome, l.created_at, l.follow_up_at, l.follow_up_note
      FROM public.leads l
      WHERE l.assigned_to = p_user
        AND ((p_kind = 'scheduled' AND l.follow_up_at >= ds) OR (p_kind = 'overdue' AND l.follow_up_at < ds))
      ORDER BY l.follow_up_at
      LIMIT lim
    ) x;
  END IF;
  RETURN jsonb_build_object('count', total, 'rows', rows);
END $function$;
REVOKE ALL ON FUNCTION public.member_followup_leads(uuid, text, text, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.member_followup_leads(uuid, text, text, int) TO authenticated, service_role;