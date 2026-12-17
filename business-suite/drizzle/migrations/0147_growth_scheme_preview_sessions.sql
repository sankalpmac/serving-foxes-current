CREATE FUNCTION public.growth_scheme_session_key() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT coalesce(nullif(auth.jwt()->>'session_id',''), (SELECT coalesce(last_sign_in_at,created_at)::text FROM auth.users WHERE id=auth.uid()));
$$;
REVOKE ALL ON FUNCTION public.growth_scheme_session_key() FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.growth_scheme_begin() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_row public.growth_scheme_acknowledgements; v_session text;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_approved(auth.uid()) THEN RAISE EXCEPTION 'Approved sign-in required'; END IF;
 v_session := public.growth_scheme_session_key();
 IF v_session IS NULL OR v_session='' THEN RAISE EXCEPTION 'Please sign in again'; END IF;
 INSERT INTO public.growth_scheme_acknowledgements(user_id,login_session) VALUES(auth.uid(),v_session) ON CONFLICT DO NOTHING;
 SELECT * INTO v_row FROM public.growth_scheme_acknowledgements WHERE user_id=auth.uid() AND login_session=v_session AND notice_version='ggs-2026-11-24';
 RETURN jsonb_build_object('id',v_row.id,'startedAt',v_row.started_at,'acknowledgedAt',v_row.acknowledged_at,'remainingSeconds',greatest(0,ceil(extract(epoch FROM (v_row.started_at+interval '5 minutes'-clock_timestamp())))));
END $$;

CREATE OR REPLACE FUNCTION public.growth_scheme_acknowledge() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_row public.growth_scheme_acknowledgements; v_name text;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_approved(auth.uid()) THEN RAISE EXCEPTION 'Approved sign-in required'; END IF;
 SELECT * INTO v_row FROM public.growth_scheme_acknowledgements WHERE user_id=auth.uid() AND login_session=public.growth_scheme_session_key() AND notice_version='ggs-2026-11-24' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Open the notice first'; END IF;
 IF v_row.acknowledged_at IS NOT NULL THEN RETURN jsonb_build_object('acknowledgedAt',v_row.acknowledged_at); END IF;
 IF clock_timestamp() < v_row.started_at+interval '5 minutes' THEN RAISE EXCEPTION 'Acknowledgement is available after five minutes'; END IF;
 UPDATE public.growth_scheme_acknowledgements SET acknowledged_at=clock_timestamp() WHERE id=v_row.id RETURNING * INTO v_row;
 SELECT coalesce(nullif(full_name,''),email) INTO v_name FROM public.profiles WHERE id=auth.uid();
 INSERT INTO public.app_notifications(user_id,type,title,body,link,ref_id)
 SELECT DISTINCT p.id,'growth_scheme_acknowledged','Growth Guarantee Scheme acknowledged',v_name || ' acknowledged the Growth Guarantee Scheme.','/admin?tab=acknowledgements',v_row.id FROM public.profiles p JOIN public.user_roles r ON r.user_id=p.id WHERE p.status='approved' AND r.role='admin';
 RETURN jsonb_build_object('acknowledgedAt',v_row.acknowledged_at);
END $$;