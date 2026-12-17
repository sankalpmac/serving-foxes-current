ALTER FUNCTION public.member_performance(uuid,text) RENAME TO member_performance_inventory;
CREATE FUNCTION public.member_performance(p_user uuid,p_tz text DEFAULT 'UTC') RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=public AS $$
DECLARE base jsonb; activity jsonb;
BEGIN
 base:=public.member_performance_inventory(p_user,p_tz);
 WITH latest AS (SELECT DISTINCT ON(lead_id) lead_id,outcome FROM public.call_logs WHERE caller_id=p_user ORDER BY lead_id,created_at DESC,id DESC)
 SELECT jsonb_build_object('called',count(*),'connected',count(*) FILTER(WHERE outcome IN('interested','not interested','callback')),'interested',count(*) FILTER(WHERE outcome='interested')) INTO activity FROM latest;
 RETURN base||activity;
END $$;
REVOKE ALL ON FUNCTION public.member_performance(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.member_performance(uuid,text) TO authenticated,service_role;
CREATE FUNCTION public.performance_caller_page(p_user uuid,p_kind text,p_page integer DEFAULT 0) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=public AS $$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_approved(auth.uid()) OR (auth.uid()<>p_user AND NOT public.can_view_team(auth.uid())) THEN RAISE EXCEPTION 'Not allowed'; END IF;
 IF p_kind NOT IN('called','connected','interested') THEN RAISE EXCEPTION 'Invalid call record kind'; END IF;
 WITH latest AS MATERIALIZED(SELECT DISTINCT ON(lead_id) id,lead_id,created_at,outcome FROM public.call_logs WHERE caller_id=p_user ORDER BY lead_id,created_at DESC,id DESC),
 matching AS MATERIALIZED(SELECT * FROM latest WHERE p_kind='called' OR (p_kind='connected' AND outcome IN('interested','not interested','callback')) OR (p_kind='interested' AND outcome='interested')),
 page AS(SELECT c.id,c.created_at AS at,c.outcome,to_jsonb(l) AS lead FROM matching c LEFT JOIN public.leads l ON l.id=c.lead_id ORDER BY c.created_at DESC,c.id OFFSET greatest(0,least(coalesce(p_page,0),100000))*50 LIMIT 50)
 SELECT jsonb_build_object('count',(SELECT count(*) FROM matching),'rows',coalesce((SELECT jsonb_agg(page) FROM page),'[]'::jsonb)) INTO result;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.performance_caller_page(uuid,text,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.performance_caller_page(uuid,text,integer) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.marketing_analytics() RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public AS $$ SELECT public.marketing_analytics_all_time('UTC'); $$;
CREATE OR REPLACE FUNCTION public.inbound_analytics() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT CASE WHEN NOT public.can_view_analytics(auth.uid()) THEN NULL ELSE jsonb_build_object(
 'cells',(SELECT coalesce(jsonb_agg(x),'[]') FROM(SELECT coalesce(process::text,'needed') process,source,count(*) volume,round(avg(extract(epoch FROM first_call_at-received_at)/60)::numeric,1) avg_first_call_minutes,count(*) FILTER(WHERE whatsapp_status='sent') sent,count(*) FILTER(WHERE whatsapp_status='delivered') delivered,count(*) FILTER(WHERE whatsapp_status='read') read,count(*) FILTER(WHERE whatsapp_status='replied') replied,count(*) FILTER(WHERE whatsapp_status='not_on_whatsapp') not_on_whatsapp,count(*) FILTER(WHERE whatsapp_status='blocked') blocked FROM public.inbound_items WHERE dismissed_at IS NULL GROUP BY 1,2)x),
 'callers',(SELECT coalesce(jsonb_agg(y),'[]') FROM(SELECT p.full_name,count(*) handled FROM public.inbound_items i JOIN LATERAL(SELECT c.caller_id FROM public.call_logs c WHERE c.lead_id=i.lead_id AND c.created_at=i.first_call_at ORDER BY c.id LIMIT 1) first_caller ON true JOIN public.profiles p ON p.id=first_caller.caller_id WHERE i.first_call_at IS NOT NULL GROUP BY p.id,p.full_name)y)
 ) END;
$$;