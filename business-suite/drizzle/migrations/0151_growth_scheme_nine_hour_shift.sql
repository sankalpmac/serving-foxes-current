CREATE OR REPLACE FUNCTION public.growth_scheme_shift_window(p_started_at timestamptz, p_now timestamptz) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT coalesce(p_now >= p_started_at AND p_now < p_started_at + interval '9 hours',false);
$$;
REVOKE ALL ON FUNCTION public.growth_scheme_shift_window(timestamptz,timestamptz) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.growth_scheme_shift_key() RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE v_shift uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_approved(auth.uid()) THEN RAISE EXCEPTION 'Approved sign-in required'; END IF;
 IF public.has_role(auth.uid(),'admin') THEN RETURN NULL; END IF;
 IF now() < timestamptz '2026-11-24 00:00:00+00' OR now() >= timestamptz '2026-12-01 00:00:00+00' THEN RETURN NULL; END IF;
 SELECT id INTO v_shift FROM public.work_sessions WHERE user_id=auth.uid() AND ended_at IS NULL AND public.growth_scheme_shift_window(started_at, now()) ORDER BY started_at DESC LIMIT 1;
 IF v_shift IS NULL THEN RETURN NULL; END IF;
 RETURN 'shift:' || v_shift::text;
END $$;
REVOKE ALL ON FUNCTION public.growth_scheme_shift_key() FROM PUBLIC,anon,authenticated;