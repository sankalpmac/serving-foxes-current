CREATE OR REPLACE FUNCTION public.search_leads(p_filters jsonb, p_limit integer DEFAULT 100, p_offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, full_name text, email text, phone text, company text, job_title text, source text, status text, notes text, assigned_to uuid, call_status text, last_call_outcome text, last_called_at timestamp with time zone, created_at timestamp with time zone, total_count bigint)
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  uid uuid := auth.uid();
  w text := 'TRUE';
  v text; q text; total bigint;
BEGIN
  IF uid IS NULL OR NOT public.is_approved(uid) THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF NOT public.has_role(uid, 'admin') THEN
    w := w || format(' AND l.assigned_to = %L::uuid', uid);
  END IF;
  v := coalesce(p_filters->>'assignee','all');
  IF v = '__unassigned__' THEN w := w || ' AND l.assigned_to IS NULL';
  ELSIF v <> 'all' THEN w := w || format(' AND l.assigned_to = %L::uuid', v); END IF;
  v := coalesce(p_filters->>'call_status','all');
  IF v <> 'all' THEN w := w || format(' AND coalesce(l.call_status,''not_called'') = %L', v); END IF;
  v := coalesce(p_filters->>'lead_status','all');
  IF v <> 'all' THEN w := w || format(' AND l.status = %L', v); END IF;
  v := coalesce(p_filters->>'source','all');
  IF v <> 'all' THEN w := w || format(' AND coalesce(l.source,'''') = %L', v); END IF;
  v := coalesce(p_filters->>'outcome','all');
  IF v <> 'all' THEN w := w || format(' AND coalesce(l.last_call_outcome,'''') = %L', v); END IF;
  v := coalesce(p_filters->>'list','all');
  IF v = '__in_any__' THEN w := w || ' AND EXISTS (SELECT 1 FROM email_list_members x WHERE x.lead_id = l.id)';
  ELSIF v = '__in_none__' THEN w := w || ' AND NOT EXISTS (SELECT 1 FROM email_list_members x WHERE x.lead_id = l.id)';
  ELSIF v <> 'all' THEN w := w || format(' AND EXISTS (SELECT 1 FROM email_list_members x WHERE x.lead_id = l.id AND x.list_id = %L::uuid)', v); END IF;
  v := coalesce(p_filters->>'contact','all');
  IF v = 'has_email' THEN w := w || ' AND l.email IS NOT NULL';
  ELSIF v = 'no_email' THEN w := w || ' AND l.email IS NULL';
  ELSIF v IN ('has_phone','callable') THEN w := w || ' AND l.phone IS NOT NULL';
  ELSIF v = 'no_phone' THEN w := w || ' AND l.phone IS NULL'; END IF;
  v := coalesce(p_filters->>'called','all');
  IF v = 'never' THEN w := w || ' AND l.last_called_at IS NULL';
  ELSIF v = '7' THEN w := w || ' AND l.last_called_at >= now() - interval ''7 days''';
  ELSIF v = '30' THEN w := w || ' AND l.last_called_at >= now() - interval ''30 days''';
  ELSIF v = 'stale' THEN w := w || ' AND l.last_called_at < now() - interval ''30 days'''; END IF;
  v := coalesce(p_filters->>'added','all');
  IF v = '7' THEN w := w || ' AND l.created_at >= now() - interval ''7 days''';
  ELSIF v = '30' THEN w := w || ' AND l.created_at >= now() - interval ''30 days''';
  ELSIF v = 'older' THEN w := w || ' AND l.created_at < now() - interval ''30 days'''; END IF;
  q := nullif(lower(trim(coalesce(p_filters->>'search',''))),'');
  IF q IS NOT NULL THEN
    w := w || format(' AND lower(coalesce(l.full_name,'''') || '' '' || coalesce(l.email,'''') || '' '' || coalesce(l.phone,'''') || '' '' || coalesce(l.company,'''') || '' '' || coalesce(l.job_title,'''') || '' '' || coalesce(l.notes,'''')) LIKE %L', '%' || q || '%');
  END IF;

  EXECUTE 'SELECT count(*) FROM leads l WHERE ' || w INTO total;
  RETURN QUERY EXECUTE format(
    'SELECT l.id, l.full_name, l.email, l.phone, l.company, l.job_title, l.source, l.status, l.notes, l.assigned_to, l.call_status, l.last_call_outcome, l.last_called_at, l.created_at, %s::bigint FROM leads l WHERE %s ORDER BY l.created_at DESC, l.id LIMIT %s OFFSET %s',
    total, w, greatest(1, least(p_limit, 1000)), greatest(0, p_offset));
END $function$;

CREATE OR REPLACE FUNCTION public.lead_filter_options()
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE r jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_approved(auth.uid()) THEN RAISE EXCEPTION 'forbidden'; END IF;
  WITH RECURSIVE
  st AS (SELECT min(status) v FROM leads WHERE status > '' UNION ALL SELECT (SELECT min(status) FROM leads WHERE status > st.v) FROM st WHERE st.v IS NOT NULL),
  so AS (SELECT min(source) v FROM leads WHERE source > '' UNION ALL SELECT (SELECT min(source) FROM leads WHERE source > so.v) FROM so WHERE so.v IS NOT NULL),
  oc AS (SELECT min(last_call_outcome) v FROM leads WHERE last_call_outcome > '' UNION ALL SELECT (SELECT min(last_call_outcome) FROM leads WHERE last_call_outcome > oc.v) FROM oc WHERE oc.v IS NOT NULL)
  SELECT jsonb_build_object(
    'statuses', coalesce((SELECT jsonb_agg(v ORDER BY v) FROM st WHERE v IS NOT NULL), '[]'::jsonb),
    'sources', coalesce((SELECT jsonb_agg(v ORDER BY v) FROM so WHERE v IS NOT NULL), '[]'::jsonb),
    'outcomes', coalesce((SELECT jsonb_agg(v ORDER BY v) FROM oc WHERE v IS NOT NULL), '[]'::jsonb),
    'total', CASE WHEN public.has_role(auth.uid(),'admin') THEN (SELECT count(*) FROM leads) ELSE (SELECT count(*) FROM leads WHERE assigned_to = auth.uid()) END,
    'unassigned', CASE WHEN public.has_role(auth.uid(),'admin') THEN (SELECT count(*) FROM leads WHERE assigned_to IS NULL) ELSE 0 END
  ) INTO r;
  RETURN r;
END $function$;

REVOKE EXECUTE ON FUNCTION public.search_leads(jsonb, integer, integer) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.lead_filter_options() FROM anon, public;
GRANT EXECUTE ON FUNCTION public.search_leads(jsonb, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.lead_filter_options() TO authenticated;