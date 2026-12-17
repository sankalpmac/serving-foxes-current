ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS website text;

DROP FUNCTION IF EXISTS public.search_leads(jsonb, integer, integer);
CREATE FUNCTION public.search_leads(p_filters jsonb, p_limit integer DEFAULT 100, p_offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, full_name text, email text, phone text, company text, job_title text, website text, source text, status text, notes text, assigned_to uuid, call_status text, last_call_outcome text, last_called_at timestamp with time zone, created_at timestamp with time zone, follow_up_at timestamp with time zone, follow_up_note text, total_count bigint)
 LANGUAGE plpgsql STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  uid uuid := auth.uid();
  w text := 'TRUE';
  v text; q text; total bigint; tz text; ord text := 'l.created_at DESC, l.id';
  day_start timestamptz; day_end timestamptz;
BEGIN
  IF uid IS NULL OR NOT public.is_approved(uid) THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF NOT public.has_role(uid, 'admin') THEN
    w := w || format(' AND l.assigned_to = %L::uuid', uid);
  END IF;
  v := coalesce(p_filters->>'assignee','all');
  IF v = '__unassigned__' THEN w := w || ' AND l.assigned_to IS NULL';
  ELSIF v <> 'all' THEN w := w || format(' AND l.assigned_to = %L::uuid', v); END IF;
  v := coalesce(p_filters->>'call_status','all');
  IF v = 'assigned' THEN w := w || ' AND l.call_status IN (''assigned'',''calling'')';
  ELSIF v <> 'all' THEN w := w || format(' AND coalesce(l.call_status,''not_called'') = %L', v); END IF;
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
  v := coalesce(p_filters->>'csv_source','all');
  IF v = '__in_none__' THEN w := w || ' AND NOT EXISTS (SELECT 1 FROM csv_source_leads c WHERE c.lead_id = l.id)';
  ELSIF v <> 'all' THEN w := w || format(' AND EXISTS (SELECT 1 FROM csv_source_leads c WHERE c.lead_id = l.id AND c.source_id = %L::uuid)', v); END IF;
  v := coalesce(p_filters->>'contact','all');
  IF v = 'has_email' THEN w := w || ' AND l.email IS NOT NULL';
  ELSIF v = 'no_email' THEN w := w || ' AND l.email IS NULL';
  ELSIF v IN ('has_phone','callable') THEN w := w || ' AND l.phone IS NOT NULL';
  ELSIF v = 'no_phone' THEN w := w || ' AND l.phone IS NULL';
  ELSIF v = 'has_website' THEN w := w || ' AND l.website IS NOT NULL';
  ELSIF v = 'no_website' THEN w := w || ' AND l.website IS NULL'; END IF;
  v := coalesce(p_filters->>'called','all');
  IF v = 'never' THEN w := w || ' AND l.last_called_at IS NULL';
  ELSIF v = '7' THEN w := w || ' AND l.last_called_at >= now() - interval ''7 days''';
  ELSIF v = '30' THEN w := w || ' AND l.last_called_at >= now() - interval ''30 days''';
  ELSIF v = 'stale' THEN w := w || ' AND l.last_called_at < now() - interval ''30 days'''; END IF;
  v := coalesce(p_filters->>'added','all');
  IF v = '7' THEN w := w || ' AND l.created_at >= now() - interval ''7 days''';
  ELSIF v = '30' THEN w := w || ' AND l.created_at >= now() - interval ''30 days''';
  ELSIF v = 'older' THEN w := w || ' AND l.created_at < now() - interval ''30 days'''; END IF;
  v := coalesce(p_filters->>'follow_up','all');
  IF v <> 'all' THEN
    tz := coalesce(nullif(p_filters->>'tz',''), 'UTC');
    BEGIN PERFORM now() AT TIME ZONE tz; EXCEPTION WHEN others THEN tz := 'UTC'; END;
    day_start := (date_trunc('day', now() AT TIME ZONE tz)) AT TIME ZONE tz;
    day_end := day_start + interval '1 day';
    IF v = 'queue' THEN w := w || ' AND (l.follow_up_at IS NOT NULL OR l.last_call_outcome = ''callback'')';
    ELSIF v = 'any' THEN w := w || ' AND l.follow_up_at IS NOT NULL';
    ELSIF v = 'due' THEN w := w || format(' AND l.follow_up_at < %L::timestamptz', day_end);
    ELSIF v = 'overdue' THEN w := w || format(' AND l.follow_up_at < %L::timestamptz', day_start);
    ELSIF v = 'today' THEN w := w || format(' AND l.follow_up_at >= %L::timestamptz AND l.follow_up_at < %L::timestamptz', day_start, day_end);
    ELSIF v = 'upcoming' THEN w := w || format(' AND l.follow_up_at >= %L::timestamptz', day_end);
    ELSIF v = 'none' THEN w := w || ' AND l.follow_up_at IS NULL'; END IF;
    IF v <> 'none' THEN ord := 'l.follow_up_at ASC NULLS LAST, l.last_called_at DESC NULLS LAST, l.id'; END IF;
  END IF;
  q := nullif(lower(trim(coalesce(p_filters->>'search',''))),'');
  IF q IS NOT NULL THEN
    w := w || format(' AND lower(coalesce(l.full_name,'''') || '' '' || coalesce(l.email,'''') || '' '' || coalesce(l.phone,'''') || '' '' || coalesce(l.company,'''') || '' '' || coalesce(l.job_title,'''') || '' '' || coalesce(l.website,'''') || '' '' || coalesce(l.notes,'''')) LIKE %L', '%' || q || '%');
  END IF;
  EXECUTE 'SELECT count(*) FROM leads l WHERE ' || w INTO total;
  RETURN QUERY EXECUTE format(
    'SELECT l.id, l.full_name, l.email, l.phone, l.company, l.job_title, l.website, l.source, l.status, l.notes, l.assigned_to, l.call_status, l.last_call_outcome, l.last_called_at, l.created_at, l.follow_up_at, l.follow_up_note, %s::bigint FROM leads l WHERE %s ORDER BY %s LIMIT %s OFFSET %s',
    total, w, ord, greatest(1, least(p_limit, 1000)), greatest(0, p_offset));
END $function$;
REVOKE EXECUTE ON FUNCTION public.search_leads(jsonb, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_leads(jsonb, integer, integer) TO authenticated;