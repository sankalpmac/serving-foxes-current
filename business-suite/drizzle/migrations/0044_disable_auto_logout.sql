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