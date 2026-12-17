CREATE OR REPLACE FUNCTION public.agent_prospect_schedule(p_member uuid, p_scenario text, p_page integer DEFAULT 0) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = public AS $$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_approved(auth.uid()) OR p_member IS NULL OR (p_member <> auth.uid() AND NOT public.has_role(auth.uid(), 'admin'::public.app_role)) THEN RAISE EXCEPTION 'This prospect schedule is private to its agent.' USING ERRCODE = '42501'; END IF;
 IF p_scenario NOT IN ('interested', 'callback') OR p_scenario IS NULL OR p_page IS NULL OR p_page < 0 OR p_page > 100000 THEN RAISE EXCEPTION 'Invalid schedule request.'; END IF;
 SELECT jsonb_build_object('rows',coalesce((SELECT jsonb_agg(to_jsonb(page)) FROM (SELECT l.* FROM public.leads l WHERE l.assigned_to=p_member AND l.last_call_outcome=p_scenario AND l.follow_up_attempts<13 AND l.contact_stopped_at IS NULL ORDER BY l.follow_up_at ASC NULLS LAST,l.id LIMIT 50 OFFSET p_page*50) page),'[]'::jsonb),'count',(SELECT count(*) FROM public.leads l WHERE l.assigned_to=p_member AND l.last_call_outcome=p_scenario AND l.follow_up_attempts<13 AND l.contact_stopped_at IS NULL)) INTO result;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.agent_prospect_schedule(uuid,text,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.agent_prospect_schedule(uuid,text,integer) TO authenticated,service_role;