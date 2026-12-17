CREATE OR REPLACE FUNCTION public.search_leads(p_filters jsonb DEFAULT '{}'::jsonb, p_limit integer DEFAULT 100, p_offset integer DEFAULT 0)
RETURNS TABLE(id uuid, full_name text, email text, phone text, company text, job_title text, website text, source text, status text, notes text, assigned_to uuid, call_status text, last_call_outcome text, last_called_at timestamp with time zone, created_at timestamp with time zone, follow_up_at timestamp with time zone, follow_up_note text, extra_emails text[], total_count bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $func$
DECLARE
  w text := 'TRUE';
  q text := coalesce(nullif(btrim(p_filters->>'q'), ''), nullif(btrim(p_filters->>'search'), ''));
  v text;
BEGIN
  IF q IS NOT NULL THEN
    w := w || ' AND (l.full_name ILIKE ''%'' || ' || quote_literal(q) || ' || ''%'' OR l.email ILIKE ''%'' || ' || quote_literal(q) || ' || ''%'' OR l.phone ILIKE ''%'' || ' || quote_literal(q) || ' || ''%'' OR l.company ILIKE ''%'' || ' || quote_literal(q) || ' || ''%'' OR l.job_title ILIKE ''%'' || ' || quote_literal(q) || ' || ''%'' OR l.notes ILIKE ''%'' || ' || quote_literal(q) || ' || ''%'')';
  END IF;
  v := coalesce(p_filters->>'status',''); IF v <> '' THEN w := w || ' AND l.status = ' || quote_literal(v); END IF;
  v := coalesce(p_filters->>'call_status',''); IF v <> '' THEN w := w || ' AND l.call_status = ' || quote_literal(v); END IF;
  v := coalesce(p_filters->>'outcome',''); IF v <> '' THEN w := w || ' AND l.last_call_outcome = ' || quote_literal(v); END IF;
  v := coalesce(p_filters->>'source',''); IF v <> '' THEN w := w || ' AND l.source = ' || quote_literal(v); END IF;
  v := coalesce(p_filters->>'csv_source','');
  IF v <> '' THEN w := w || ' AND EXISTS (SELECT 1 FROM public.csv_source_leads csl WHERE csl.lead_id = l.id AND csl.source_id = ' || quote_literal(v) || '::uuid)'; END IF;
  v := coalesce(p_filters->>'assigned','all');
  IF v = 'unassigned' THEN w := w || ' AND l.assigned_to IS NULL';
  ELSIF v = 'assigned' THEN w := w || ' AND l.assigned_to IS NOT NULL';
  ELSIF v <> 'all' AND v <> '' THEN w := w || ' AND l.assigned_to = ' || quote_literal(v) || '::uuid'; END IF;
  v := coalesce(p_filters->>'followups','all');
  IF v = 'due' THEN w := w || ' AND l.follow_up_at IS NOT NULL AND l.follow_up_at <= now()';
  ELSIF v = 'upcoming' THEN w := w || ' AND l.follow_up_at IS NOT NULL AND l.follow_up_at > now()';
  ELSIF v = 'any' THEN w := w || ' AND l.follow_up_at IS NOT NULL'; END IF;
  v := coalesce(p_filters->>'finder','all');
  IF v = 'has_email' THEN w := w || ' AND public.is_real_email(l.email)';
  ELSIF v = 'needs_email' THEN w := w || ' AND l.website IS NOT NULL AND NOT public.is_real_email(l.email)';
  ELSIF v = 'found' THEN w := w || ' AND l.email_finder_status = ''found''';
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
  ELSIF v = '30' THEN w := w || ' AND l.created_at >= now() - interval ''30 days'''; END IF;
  RETURN QUERY EXECUTE
    'SELECT l.id, l.full_name, l.email, l.phone, l.company, l.job_title, l.website, l.source, l.status, l.notes, l.assigned_to, l.call_status, l.last_call_outcome, l.last_called_at, l.created_at, l.follow_up_at, l.follow_up_note, l.extra_emails, count(*) OVER () AS total_count FROM public.leads l WHERE ' || w || ' ORDER BY l.created_at DESC LIMIT ' || greatest(1, least(coalesce(p_limit,100), 500)) || ' OFFSET ' || greatest(0, coalesce(p_offset,0));
END;
$func$;