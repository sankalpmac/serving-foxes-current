CREATE OR REPLACE FUNCTION public.performance_followup_page(p_user uuid, p_kind text, p_tz text DEFAULT 'UTC', p_page integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE ds timestamptz; de timestamptz; total bigint; records jsonb; offn integer := greatest(0, least(coalesce(p_page,0),100000))*50;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_approved(auth.uid()) OR (auth.uid() <> p_user AND NOT public.can_view_team(auth.uid())) THEN RAISE EXCEPTION 'Not allowed'; END IF;
 IF p_kind NOT IN ('done','scheduled','overdue','today','upcoming') THEN RAISE EXCEPTION 'Unknown follow-up list'; END IF;
 ds := date_trunc('day', now() AT TIME ZONE p_tz) AT TIME ZONE p_tz;
 de := (date_trunc('day', now() AT TIME ZONE p_tz) + interval '1 day') AT TIME ZONE p_tz;
 IF p_kind='done' THEN
  SELECT count(*) INTO total FROM public.followups_done_by(p_user);
  SELECT coalesce(jsonb_agg(x ORDER BY x.done_at DESC,x.id),'[]'::jsonb) INTO records FROM (
   SELECT l.*,d.done_at,d.scheduled_for FROM public.followups_done_by(p_user) d JOIN public.leads l ON l.id=d.lead_id
   ORDER BY d.done_at DESC,l.id OFFSET offn LIMIT 50
  ) x;
 ELSE
  SELECT count(*) INTO total FROM public.leads l WHERE l.assigned_to=p_user AND (
   (p_kind='scheduled' AND l.follow_up_at>=ds) OR (p_kind='overdue' AND l.follow_up_at<ds) OR
   (p_kind='today' AND l.follow_up_at>=ds AND l.follow_up_at<de) OR (p_kind='upcoming' AND l.follow_up_at>=de));
  SELECT coalesce(jsonb_agg(x ORDER BY x.follow_up_at,x.id),'[]'::jsonb) INTO records FROM (
   SELECT l.* FROM public.leads l WHERE l.assigned_to=p_user AND (
    (p_kind='scheduled' AND l.follow_up_at>=ds) OR (p_kind='overdue' AND l.follow_up_at<ds) OR
    (p_kind='today' AND l.follow_up_at>=ds AND l.follow_up_at<de) OR (p_kind='upcoming' AND l.follow_up_at>=de))
   ORDER BY l.follow_up_at,l.id OFFSET offn LIMIT 50
  ) x;
 END IF;
 RETURN jsonb_build_object('count',total,'rows',records);
END $$;
REVOKE ALL ON FUNCTION public.performance_followup_page(uuid,text,text,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.performance_followup_page(uuid,text,text,integer) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.performance_interested_page(p_user uuid,p_start timestamptz DEFAULT NULL,p_end timestamptz DEFAULT NULL,p_tz text DEFAULT 'UTC',p_page integer DEFAULT 0,p_days text[] DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_approved(auth.uid()) OR (auth.uid()<>p_user AND NOT public.can_view_team(auth.uid())) THEN RAISE EXCEPTION 'Not allowed'; END IF;
 WITH records AS (
  SELECT DISTINCT ON (c.lead_id,(c.created_at AT TIME ZONE p_tz)::date) c.id,c.lead_id,c.created_at,c.outcome
  FROM public.call_logs c WHERE c.caller_id=p_user AND c.outcome='interested'
  AND (p_start IS NULL OR c.created_at>=p_start) AND (p_end IS NULL OR c.created_at<p_end)
  AND (p_days IS NULL OR ((c.created_at AT TIME ZONE p_tz)::date)::text=ANY(p_days))
  ORDER BY c.lead_id,(c.created_at AT TIME ZONE p_tz)::date,c.created_at DESC,c.id
 ), page AS (SELECT r.id,r.created_at AS at,r.outcome,to_jsonb(l) AS lead FROM records r LEFT JOIN public.leads l ON l.id=r.lead_id ORDER BY r.created_at DESC,r.id OFFSET greatest(0,least(coalesce(p_page,0),100000))*50 LIMIT 50)
 SELECT jsonb_build_object('count',(SELECT count(*) FROM records),'rows',coalesce((SELECT jsonb_agg(page) FROM page),'[]'::jsonb)) INTO result;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.performance_interested_page(uuid,timestamptz,timestamptz,text,integer,text[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.performance_interested_page(uuid,timestamptz,timestamptz,text,integer,text[]) TO authenticated,service_role;