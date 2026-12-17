CREATE OR REPLACE FUNCTION public.search_leads(p_filters jsonb DEFAULT '{}'::jsonb, p_limit integer DEFAULT 100, p_offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, full_name text, email text, phone text, company text, job_title text, website text, source text, status text, notes text, assigned_to uuid, call_status text, last_call_outcome text, last_called_at timestamp with time zone, created_at timestamp with time zone, follow_up_at timestamp with time zone, follow_up_note text, extra_emails text[], total_count bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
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
  ELSIF v = 'no_website' THEN w := w || ' AND l.website IS NULL';
  ELSIF v = 'needs_email' THEN w := w || $$ AND l.website IS NOT NULL AND (l.email IS NULL OR btrim(l.email) = '')$$;
  ELSIF v = 'finder_email' THEN w := w || ' AND l.email_source = ''email_finder''';
  ELSIF v = 'finder_not_found' THEN w := w || ' AND l.email_finder_status = ''not_found'''; END IF;
  IF coalesce(p_filters->>'skip_not_found','') = 'true' THEN
    w := w || ' AND l.email_finder_status IS DISTINCT FROM ''not_found''';
  END IF;
  IF coalesce(p_filters->>'require_website','') = 'true' THEN
    w := w || ' AND l.website IS NOT NULL';
  END IF;
  IF coalesce(p_filters->>'require_no_email','') = 'true' THEN
    w := w || $$ AND NOT public.is_real_email(l.email)$$;
  END IF;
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
    IF v = 'overdue' THEN w := w || format(' AND l.follow_up_at < %L', day_start);
    ELSIF v = 'today' THEN w := w || format(' AND l.follow_up_at >= %L AND l.follow_up_at < %L', day_start, day_end);
    ELSIF v = 'upcoming' THEN w := w || format(' AND l.follow_up_at >= %L', day_end);
    ELSIF v = 'due' THEN w := w || format(' AND l.follow_up_at < %L', day_end);
    ELSIF v = 'any' THEN w := w || ' AND l.follow_up_at IS NOT NULL';
    ELSIF v = 'none' THEN w := w || ' AND l.follow_up_at IS NULL';
    ELSIF v = 'queue' THEN w := w || $$ AND (l.follow_up_at IS NOT NULL OR l.last_call_outcome IN ('interested','callback'))$$;
    END IF;
  END IF;
  q := nullif(btrim(coalesce(nullif(p_filters->>'search',''), p_filters->>'q', '')), '');
  IF q IS NOT NULL THEN
    w := w || format($f$ AND lower(coalesce(l.full_name,'') || ' ' || coalesce(l.email,'') || ' ' || coalesce(l.phone,'') || ' ' || coalesce(l.company,'') || ' ' || coalesce(l.job_title,'') || ' ' || coalesce(l.notes,'')) LIKE %L$f$,
      '%' || lower(replace(replace(q,'%','\%'),'_','\_')) || '%');
  END IF;
  v := coalesce(p_filters->>'sort','newest');
  IF v = 'oldest' THEN ord := 'l.created_at ASC, l.id';
  ELSIF v = 'name' THEN ord := 'l.full_name ASC NULLS LAST, l.id';
  ELSIF v = 'follow_up' THEN ord := 'l.follow_up_at ASC NULLS LAST, l.id'; END IF;
  EXECUTE format('SELECT count(*) FROM leads l WHERE %s', w) INTO total;
  RETURN QUERY EXECUTE format(
    'SELECT l.id, l.full_name, l.email, l.phone, l.company, l.job_title, l.website, l.source, l.status, l.notes, l.assigned_to, l.call_status, l.last_call_outcome, l.last_called_at, l.created_at, l.follow_up_at, l.follow_up_note, l.extra_emails, %L::bigint FROM leads l WHERE %s ORDER BY %s LIMIT %s OFFSET %s',
    total, w, ord, p_limit, p_offset);
END;
$function$;