-- Trusted code (security definer functions, service role, migrations) may write shifts freely.
CREATE OR REPLACE FUNCTION public.guard_work_session_update()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
BEGIN
  IF current_user NOT IN ('authenticated','anon') OR public.is_manager(auth.uid()) THEN
    RETURN NEW;
  END IF;
  IF OLD.ended_at IS NOT NULL OR NEW.started_at <> OLD.started_at OR NEW.user_id <> OLD.user_id
     OR NEW.edited_by_admin <> OLD.edited_by_admin THEN
    RAISE EXCEPTION 'Only an open session can be ended';
  END IF;
  NEW.ended_at := now();
  RETURN NEW;
END $function$;

-- Attendance statuses (Available / Break / Unavailable) inside each shift, plus rule violations.
ALTER TABLE public.work_sessions
  ADD COLUMN IF NOT EXISTS current_status text,
  ADD COLUMN IF NOT EXISTS status_since timestamptz,
  ADD COLUMN IF NOT EXISTS auto_ended boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS available_checked boolean NOT NULL DEFAULT false;

-- Shifts from before this feature are never judged against the new rules.
UPDATE public.work_sessions SET available_checked = true;
UPDATE public.work_sessions SET current_status = 'available', status_since = started_at WHERE ended_at IS NULL;

CREATE TABLE public.work_status_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.work_sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  status text NOT NULL CHECK (status IN ('available','break','unavailable')),
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX work_status_periods_session ON public.work_status_periods (session_id, started_at);
CREATE INDEX work_status_periods_user ON public.work_status_periods (user_id, started_at DESC);
CREATE UNIQUE INDEX work_status_periods_one_open ON public.work_status_periods (session_id) WHERE ended_at IS NULL;

-- Backfill the one period for shifts still open at migration time.
INSERT INTO public.work_status_periods (session_id, user_id, status, started_at)
SELECT id, user_id, 'available', started_at FROM public.work_sessions WHERE ended_at IS NULL;

GRANT SELECT ON public.work_status_periods TO authenticated;
GRANT ALL ON public.work_status_periods TO service_role;
ALTER TABLE public.work_status_periods ENABLE ROW LEVEL SECURITY;
CREATE POLICY "read own or managed status periods" ON public.work_status_periods FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_manager(auth.uid()));

CREATE TABLE public.attendance_violations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  session_id uuid NOT NULL REFERENCES public.work_sessions(id) ON DELETE CASCADE,
  period_id uuid REFERENCES public.work_status_periods(id) ON DELETE CASCADE,
  rule text NOT NULL CHECK (rule IN ('unavailable_stretch','unavailable_total','break_total','available_short')),
  minutes numeric NOT NULL DEFAULT 0,
  strike_number integer,
  strike_month text,
  notify_member boolean NOT NULL DEFAULT false,
  notify_staff boolean NOT NULL DEFAULT false,
  member_emailed_at timestamptz,
  staff_emailed_at timestamptz,
  email_attempts integer NOT NULL DEFAULT 0,
  email_error text,
  user_name text,
  user_email text,
  seen_at timestamptz,
  seen_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX attendance_violations_one_per_period ON public.attendance_violations (period_id) WHERE period_id IS NOT NULL;
CREATE UNIQUE INDEX attendance_violations_one_per_shift_rule ON public.attendance_violations (session_id, rule) WHERE rule <> 'unavailable_stretch';
CREATE INDEX attendance_violations_user_month ON public.attendance_violations (user_id, strike_month);
CREATE INDEX attendance_violations_created ON public.attendance_violations (created_at DESC);
CREATE INDEX attendance_violations_unseen ON public.attendance_violations (created_at DESC) WHERE seen_at IS NULL;

GRANT SELECT ON public.attendance_violations TO authenticated;
GRANT ALL ON public.attendance_violations TO service_role;
ALTER TABLE public.attendance_violations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "staff read attendance violations" ON public.attendance_violations FOR SELECT TO authenticated
  USING (public.is_manager(auth.uid()) OR public.has_role(auth.uid(), 'hr_consultant'));

-- Members can no longer write shifts directly; they go through work_set_status.
ALTER POLICY "Members start own sessions" ON public.work_sessions
  WITH CHECK (public.is_manager(auth.uid()) AND edited_by_admin = false);
ALTER POLICY "Members end own open sessions" ON public.work_sessions
  USING (public.is_manager(auth.uid())) WITH CHECK (public.is_manager(auth.uid()));

-- Closes a shift and its open status period at a given moment.
CREATE OR REPLACE FUNCTION public.work_close_session(p_session uuid, p_at timestamptz, p_auto boolean)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  UPDATE public.work_status_periods SET ended_at = greatest(started_at, p_at)
   WHERE session_id = p_session AND ended_at IS NULL;
  UPDATE public.work_sessions SET ended_at = greatest(started_at, p_at), current_status = NULL,
         status_since = NULL, auto_ended = p_auto
   WHERE id = p_session AND ended_at IS NULL;
END $function$;
REVOKE ALL ON FUNCTION public.work_close_session(uuid, timestamptz, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.work_close_session(uuid, timestamptz, boolean) TO service_role;

-- The only way a non-admin logs in, changes status or logs out. Uses server time.
CREATE OR REPLACE FUNCTION public.work_set_status(p_status text)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  uid uuid := auth.uid();
  t timestamptz := now();
  s public.work_sessions%ROWTYPE;
BEGIN
  IF uid IS NULL OR NOT public.is_approved(uid) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF p_status NOT IN ('available','break','unavailable','logged_out') THEN RAISE EXCEPTION 'Unknown status'; END IF;

  SELECT * INTO s FROM public.work_sessions WHERE user_id = uid AND ended_at IS NULL FOR UPDATE;
  -- A shift that already ran its 9 hours ends at the 9-hour mark.
  IF s.id IS NOT NULL AND s.started_at + interval '9 hours' <= t THEN
    PERFORM public.work_close_session(s.id, s.started_at + interval '9 hours', true);
    s := NULL;
  END IF;

  IF p_status = 'logged_out' THEN
    IF s.id IS NOT NULL THEN PERFORM public.work_close_session(s.id, t, false); END IF;
    RETURN NULL;
  END IF;

  IF s.id IS NULL THEN
    INSERT INTO public.work_sessions (user_id, started_at, current_status, status_since)
    VALUES (uid, t, p_status, t) RETURNING * INTO s;
  ELSE
    IF s.current_status = p_status THEN RETURN s.id; END IF;
    UPDATE public.work_status_periods SET ended_at = t WHERE session_id = s.id AND ended_at IS NULL;
    UPDATE public.work_sessions SET current_status = p_status, status_since = t WHERE id = s.id;
  END IF;
  INSERT INTO public.work_status_periods (session_id, user_id, status, started_at) VALUES (s.id, uid, p_status, t);
  RETURN s.id;
END $function$;
REVOKE ALL ON FUNCTION public.work_set_status(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.work_set_status(text) TO authenticated;

-- Scheduled: end every shift that has run 9 hours, at the 9-hour mark.
CREATE OR REPLACE FUNCTION public.attendance_auto_logout()
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE r record; n integer := 0;
BEGIN
  FOR r IN SELECT id, started_at FROM public.work_sessions
            WHERE ended_at IS NULL AND started_at + interval '9 hours' <= now() LOOP
    PERFORM public.work_close_session(r.id, r.started_at + interval '9 hours', true);
    n := n + 1;
  END LOOP;
  RETURN n;
END $function$;
REVOKE ALL ON FUNCTION public.attendance_auto_logout() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.attendance_auto_logout() TO service_role;

-- Admin / HR / senior consultant clear the in-CMS warning badge.
CREATE OR REPLACE FUNCTION public.mark_attendance_alerts_seen(p_ids uuid[])
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT (public.is_manager(auth.uid()) OR public.has_role(auth.uid(), 'hr_consultant')) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;
  UPDATE public.attendance_violations SET seen_at = now(), seen_by = auth.uid()
   WHERE id = ANY(p_ids) AND seen_at IS NULL;
END $function$;
REVOKE ALL ON FUNCTION public.mark_attendance_alerts_seen(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_attendance_alerts_seen(uuid[]) TO authenticated;