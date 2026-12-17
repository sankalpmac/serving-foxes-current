CREATE OR REPLACE FUNCTION public.csv_source_analytics()
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE r jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
  WITH multi AS (
    SELECT lead_id FROM csv_source_leads GROUP BY lead_id HAVING count(*) > 1
  ), base AS (
    SELECT sl.source_id, l.assigned_to, l.last_called_at, l.last_call_outcome, l.phone, l.email,
           (m.lead_id IS NOT NULL) AS shared
    FROM csv_source_leads sl
    JOIN leads l ON l.id = sl.lead_id
    LEFT JOIN multi m ON m.lead_id = sl.lead_id
  ), agg AS (
    SELECT source_id,
      count(*) leads,
      count(*) FILTER (WHERE assigned_to IS NOT NULL) assigned,
      count(*) FILTER (WHERE last_called_at IS NOT NULL OR last_call_outcome IS NOT NULL) called,
      count(*) FILTER (WHERE last_call_outcome IN ('interested','not interested','callback')) connected,
      count(*) FILTER (WHERE last_call_outcome = 'interested') interested,
      count(*) FILTER (WHERE last_call_outcome = 'wrong number') wrong_number,
      count(*) FILTER (WHERE length(regexp_replace(coalesce(phone,''), '\D', '', 'g')) >= 7) has_phone,
      count(*) FILTER (WHERE email LIKE '%_@_%._%' AND email NOT LIKE '% %') has_email,
      count(*) FILTER (WHERE shared) overlap
    FROM base GROUP BY source_id
  ), oc AS (
    SELECT source_id, jsonb_object_agg(o, c) outcomes FROM (
      SELECT source_id, coalesce(last_call_outcome,'not called yet') o, count(*) c FROM base GROUP BY 1, 2
    ) z GROUP BY source_id
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', s.id, 'label', s.label, 'file_name', s.file_name, 'created_at', s.created_at,
      'total_rows', s.total_rows, 'matched_rows', s.matched_rows, 'created_rows', s.created_rows,
      'unmatched_rows', s.unmatched_rows, 'duplicate_rows', s.duplicate_rows,
      'leads', coalesce(a.leads,0), 'assigned', coalesce(a.assigned,0), 'called', coalesce(a.called,0),
      'connected', coalesce(a.connected,0), 'interested', coalesce(a.interested,0), 'wrong_number', coalesce(a.wrong_number,0),
      'has_phone', coalesce(a.has_phone,0), 'has_email', coalesce(a.has_email,0), 'overlap', coalesce(a.overlap,0),
      'outcomes', coalesce(oc.outcomes,'{}'::jsonb)
    ) ORDER BY s.created_at DESC), '[]'::jsonb) INTO r
  FROM csv_sources s LEFT JOIN agg a ON a.source_id = s.id LEFT JOIN oc ON oc.source_id = s.id;
  RETURN r;
END $function$;