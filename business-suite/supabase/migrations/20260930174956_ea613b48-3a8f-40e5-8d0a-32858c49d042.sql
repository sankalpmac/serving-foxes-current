CREATE OR REPLACE FUNCTION public.lead_filter_options()
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE r jsonb; adm boolean;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_approved(auth.uid()) THEN RAISE EXCEPTION 'forbidden'; END IF;
  adm := public.has_role(auth.uid(),'admin');
  SELECT jsonb_build_object(
    'statuses', coalesce((SELECT jsonb_agg(s ORDER BY s) FROM (SELECT status s FROM leads WHERE status <> '' GROUP BY 1 ORDER BY count(*) DESC LIMIT 100) x), '[]'::jsonb),
    'sources', coalesce((SELECT jsonb_agg(s ORDER BY s) FROM (SELECT source s FROM leads WHERE source <> '' GROUP BY 1 ORDER BY count(*) DESC LIMIT 200) x), '[]'::jsonb),
    'outcomes', coalesce((SELECT jsonb_agg(s ORDER BY s) FROM (SELECT last_call_outcome s FROM leads WHERE last_call_outcome <> '' GROUP BY 1 ORDER BY count(*) DESC LIMIT 100) x), '[]'::jsonb),
    'total', CASE WHEN adm THEN (SELECT count(*) FROM leads) ELSE (SELECT count(*) FROM leads WHERE assigned_to = auth.uid()) END,
    'unassigned', CASE WHEN adm THEN (SELECT count(*) FROM leads WHERE assigned_to IS NULL) ELSE 0 END
  ) INTO r;
  RETURN r;
END $function$;