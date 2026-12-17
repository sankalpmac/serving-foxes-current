CREATE OR REPLACE FUNCTION public.can_correct_shifts(_user_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT _user_id = auth.uid() AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role IN ('admin'::public.app_role,'hr_consultant'::public.app_role))
$$;
REVOKE EXECUTE ON FUNCTION public.can_correct_shifts(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_correct_shifts(uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS "Admins delete sessions" ON public.work_sessions;
CREATE POLICY "Admins delete sessions" ON public.work_sessions FOR DELETE TO authenticated USING (public.can_correct_shifts(auth.uid()));
DROP POLICY IF EXISTS "Members end own open sessions" ON public.work_sessions;
CREATE POLICY "Members end own open sessions" ON public.work_sessions FOR UPDATE TO authenticated USING (public.can_correct_shifts(auth.uid())) WITH CHECK (public.can_correct_shifts(auth.uid()));
DROP POLICY IF EXISTS "Members start own sessions" ON public.work_sessions;
CREATE POLICY "Members start own sessions" ON public.work_sessions FOR INSERT TO authenticated WITH CHECK (public.can_correct_shifts(auth.uid()) AND edited_by_admin = false);

CREATE OR REPLACE FUNCTION public.guard_work_session_insert() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $f$
BEGIN
  IF NOT public.can_correct_shifts(auth.uid()) THEN NEW.started_at := now(); NEW.ended_at := NULL; END IF;
  RETURN NEW;
END $f$;
CREATE OR REPLACE FUNCTION public.guard_work_session_update() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $f$
BEGIN
  IF current_user NOT IN ('authenticated','anon') OR public.can_correct_shifts(auth.uid()) THEN RETURN NEW; END IF;
  IF OLD.ended_at IS NOT NULL OR NEW.started_at <> OLD.started_at OR NEW.user_id <> OLD.user_id OR NEW.edited_by_admin <> OLD.edited_by_admin THEN
    RAISE EXCEPTION 'Only an open session can be ended';
  END IF;
  NEW.ended_at := now();
  RETURN NEW;
END $f$;