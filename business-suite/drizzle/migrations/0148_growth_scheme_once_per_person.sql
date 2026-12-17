CREATE OR REPLACE FUNCTION public.growth_scheme_begin() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_row public.growth_scheme_acknowledgements; v_session text;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_approved(auth.uid()) THEN RAISE EXCEPTION 'Approved sign-in required'; END IF;
 SELECT * INTO v_row FROM public.growth_scheme_acknowledgements WHERE user_id=auth.uid() AND notice_version='ggs-2026-11-24' AND acknowledged_at IS NOT NULL ORDER BY acknowledged_at LIMIT 1;
 IF FOUND THEN RETURN jsonb_build_object('id',v_row.id,'startedAt',v_row.started_at,'acknowledgedAt',v_row.acknowledged_at,'remainingSeconds',0); END IF;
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
 PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text || ':ggs-2026-11-24',0));
 SELECT * INTO v_row FROM public.growth_scheme_acknowledgements WHERE user_id=auth.uid() AND notice_version='ggs-2026-11-24' AND acknowledged_at IS NOT NULL ORDER BY acknowledged_at LIMIT 1;
 IF FOUND THEN RETURN jsonb_build_object('acknowledgedAt',v_row.acknowledged_at); END IF;
 SELECT * INTO v_row FROM public.growth_scheme_acknowledgements WHERE user_id=auth.uid() AND login_session=public.growth_scheme_session_key() AND notice_version='ggs-2026-11-24' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Open the notice first'; END IF;
 IF clock_timestamp() < v_row.started_at+interval '5 minutes' THEN RAISE EXCEPTION 'Acknowledgement is available after five minutes'; END IF;
 UPDATE public.growth_scheme_acknowledgements SET acknowledged_at=clock_timestamp() WHERE id=v_row.id RETURNING * INTO v_row;
 SELECT coalesce(nullif(full_name,''),email) INTO v_name FROM public.profiles WHERE id=auth.uid();
 INSERT INTO public.app_notifications(user_id,type,title,body,link,ref_id)
 SELECT DISTINCT p.id,'growth_scheme_acknowledged','Growth Guarantee Scheme acknowledged',v_name || ' acknowledged the Growth Guarantee Scheme.','/admin?tab=acknowledgements',v_row.id FROM public.profiles p JOIN public.user_roles r ON r.user_id=p.id WHERE p.status='approved' AND r.role='admin';
 RETURN jsonb_build_object('acknowledgedAt',v_row.acknowledged_at);
END $$;

CREATE OR REPLACE FUNCTION public.growth_scheme_report(p_page integer DEFAULT 0) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE v_rows jsonb; v_total integer;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_approved(auth.uid()) OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Admin only'; END IF;
 IF p_page<0 OR p_page>100000 THEN RAISE EXCEPTION 'Invalid page'; END IF;
 SELECT count(*) INTO v_total FROM public.profiles WHERE status='approved';
 SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) INTO v_rows FROM (
 SELECT p.id,p.full_name,p.email,a.started_at,a.acknowledged_at,
 (SELECT count(*) FROM public.growth_scheme_acknowledgements g WHERE g.user_id=p.id AND g.acknowledged_at IS NOT NULL) AS acknowledgement_count
 FROM public.profiles p LEFT JOIN LATERAL (SELECT started_at,acknowledged_at FROM public.growth_scheme_acknowledgements g WHERE g.user_id=p.id AND g.notice_version='ggs-2026-11-24' ORDER BY (acknowledged_at IS NOT NULL) DESC,started_at DESC LIMIT 1) a ON true
 WHERE p.status='approved' ORDER BY p.email,p.id LIMIT 50 OFFSET p_page*50
 ) q;
 RETURN jsonb_build_object('rows',v_rows,'total',v_total);
END $$;