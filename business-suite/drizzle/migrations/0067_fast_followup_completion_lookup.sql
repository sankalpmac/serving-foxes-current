CREATE OR REPLACE FUNCTION public.followups_done_by(p_user uuid)
RETURNS TABLE(lead_id uuid,done_at timestamptz,scheduled_for text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH s AS (
  SELECT e.lead_id,e.created_at,e.detail,lead(e.created_at) OVER(PARTITION BY e.lead_id ORDER BY e.created_at) AS next_set
  FROM public.lead_events e WHERE e.type='follow_up_set'
 )
 SELECT s.lead_id,x.at,s.detail FROM s CROSS JOIN LATERAL (
  SELECT firsts.actor,firsts.at FROM (
   (SELECT c.caller_id AS actor,c.created_at AS at FROM public.call_logs c
    WHERE c.lead_id=s.lead_id AND c.created_at>s.created_at AND (s.next_set IS NULL OR c.created_at<s.next_set)
    ORDER BY c.created_at LIMIT 1)
   UNION ALL
   (SELECT d.actor_id AS actor,d.created_at AS at FROM public.lead_events d
    WHERE d.lead_id=s.lead_id AND d.type='follow_up_done' AND d.created_at>s.created_at AND (s.next_set IS NULL OR d.created_at<s.next_set)
    ORDER BY d.created_at LIMIT 1)
  ) firsts ORDER BY firsts.at LIMIT 1
 ) x WHERE x.actor=p_user
$$;