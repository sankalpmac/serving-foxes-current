CREATE OR REPLACE FUNCTION public.prospect_followup_eligible(p_outcome text,p_attempts integer,p_contact_open boolean)
RETURNS boolean LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path=public AS $$ SELECT coalesce(p_outcome IN ('interested','callback') AND p_attempts<13 AND p_contact_open,false) $$;
REVOKE ALL ON FUNCTION public.prospect_followup_eligible(text,integer,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.prospect_followup_eligible(text,integer,boolean) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.performance_followup_summary(p_user uuid,p_tz text DEFAULT 'UTC')
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=public AS $$
DECLARE ds timestamptz; de timestamptz; result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_approved(auth.uid()) OR (auth.uid()<>p_user AND NOT public.can_view_team(auth.uid())) THEN RAISE EXCEPTION 'Not allowed'; END IF;
 ds:=date_trunc('day',now() AT TIME ZONE p_tz) AT TIME ZONE p_tz;
 de:=(date_trunc('day',now() AT TIME ZONE p_tz)+interval '1 day') AT TIME ZONE p_tz;
 SELECT jsonb_build_object('active',count(*),'callbacks',count(*) FILTER(WHERE last_call_outcome='callback'),'today',count(*) FILTER(WHERE follow_up_at>=ds AND follow_up_at<de),'upcoming',count(*) FILTER(WHERE follow_up_at>=de),'overdue',count(*) FILTER(WHERE follow_up_at<ds),'undated',count(*) FILTER(WHERE follow_up_at IS NULL)) INTO result
 FROM public.leads l WHERE l.assigned_to=p_user AND public.prospect_followup_eligible(l.last_call_outcome,l.follow_up_attempts,public.lead_contact_open(l.id));
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.performance_followup_summary(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.performance_followup_summary(uuid,text) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.performance_followup_page(p_user uuid,p_kind text,p_tz text DEFAULT 'UTC',p_page integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=public AS $$
DECLARE ds timestamptz; de timestamptz; result jsonb; offn integer:=greatest(0,least(coalesce(p_page,0),100000))*50;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_approved(auth.uid()) OR (auth.uid()<>p_user AND NOT public.can_view_team(auth.uid())) THEN RAISE EXCEPTION 'Not allowed'; END IF;
 IF p_kind NOT IN ('active','callbacks','undated','done','scheduled','overdue','today','upcoming') THEN RAISE EXCEPTION 'Unknown follow-up list'; END IF;
 ds:=date_trunc('day',now() AT TIME ZONE p_tz) AT TIME ZONE p_tz;
 de:=(date_trunc('day',now() AT TIME ZONE p_tz)+interval '1 day') AT TIME ZONE p_tz;
 WITH eligible AS (
 SELECT l.* FROM public.leads l WHERE l.assigned_to=p_user AND public.prospect_followup_eligible(l.last_call_outcome,l.follow_up_attempts,public.lead_contact_open(l.id)) AND (
 p_kind IN ('active','done') OR (p_kind='callbacks' AND l.last_call_outcome='callback') OR (p_kind='undated' AND l.follow_up_at IS NULL) OR
 (p_kind='scheduled' AND l.follow_up_at>=ds) OR (p_kind='overdue' AND l.follow_up_at<ds) OR
 (p_kind='today' AND l.follow_up_at>=ds AND l.follow_up_at<de) OR (p_kind='upcoming' AND l.follow_up_at>=de))
 ), page AS (SELECT * FROM eligible ORDER BY follow_up_at ASC NULLS LAST,id OFFSET offn LIMIT 50)
 SELECT jsonb_build_object('count',(SELECT count(*) FROM eligible),'rows',coalesce((SELECT jsonb_agg(page ORDER BY follow_up_at ASC NULLS LAST,id) FROM page),'[]'::jsonb)) INTO result;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.performance_followup_page(uuid,text,text,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.performance_followup_page(uuid,text,text,integer) TO authenticated,service_role;
DO $$ DECLARE definition text; BEGIN
 SELECT pg_get_functiondef('public.search_leads(jsonb,integer,integer)'::regprocedure) INTO definition;
 definition:=replace(definition,$old$AND (l.follow_up_at IS NOT NULL OR l.last_call_outcome IN ('interested','callback'))$old$,$new$AND public.prospect_followup_eligible(l.last_call_outcome,l.follow_up_attempts,public.lead_contact_open(l.id))$new$);
 EXECUTE definition;
END $$;