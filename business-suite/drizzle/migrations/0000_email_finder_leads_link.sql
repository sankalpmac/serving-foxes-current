ALTER TABLE public.email_finder_jobs
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'csv',
  ADD COLUMN IF NOT EXISTS auto_apply boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS replace_existing boolean NOT NULL DEFAULT false;
ALTER TABLE public.email_finder_rows
  ADD COLUMN IF NOT EXISTS lead_id uuid,
  ADD COLUMN IF NOT EXISTS applied_email text;
CREATE INDEX IF NOT EXISTS email_finder_rows_lead_idx ON public.email_finder_rows(lead_id) WHERE lead_id IS NOT NULL;
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS extra_emails text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS email_source text,
  ADD COLUMN IF NOT EXISTS email_found_at timestamptz,
  ADD COLUMN IF NOT EXISTS email_finder_status text;
CREATE INDEX IF NOT EXISTS leads_website_needs_email_idx ON public.leads(created_at DESC) WHERE website IS NOT NULL;

CREATE OR REPLACE FUNCTION public.is_real_email(e text) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $$ SELECT coalesce(e,'') ~* '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' $$;

CREATE OR REPLACE FUNCTION public.finder_write_back(p_row uuid, p_email text, p_replace boolean DEFAULT false)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r record; l record; nm text;
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
  SELECT * INTO r FROM email_finder_rows WHERE id = p_row;
  IF r IS NULL OR r.lead_id IS NULL THEN RETURN 'no_lead'; END IF;
  SELECT id, email INTO l FROM leads WHERE id = r.lead_id;
  IF l IS NULL THEN RETURN 'no_lead'; END IF;
  IF p_email IS NULL THEN
    IF cardinality(r.emails) = 0 THEN
      UPDATE leads SET email_finder_status = 'not_found' WHERE id = l.id;
      RETURN 'not_found';
    END IF;
    UPDATE leads SET email_finder_status = 'found', extra_emails = r.emails WHERE id = l.id;
    RETURN 'found';
  END IF;
  p_email := lower(trim(p_email));
  IF public.is_real_email(l.email) AND NOT p_replace AND lower(l.email) <> p_email THEN
    UPDATE leads SET extra_emails = r.emails, email_finder_status = 'found' WHERE id = l.id;
    RETURN 'kept_existing';
  END IF;
  UPDATE leads SET email = p_email, extra_emails = array_remove(r.emails, p_email),
    email_source = 'email_finder', email_found_at = now(), email_finder_status = 'applied' WHERE id = l.id;
  UPDATE email_finder_rows SET applied_email = p_email WHERE id = p_row;
  SELECT coalesce(full_name, email) INTO nm FROM profiles WHERE id = auth.uid();
  INSERT INTO lead_events(lead_id, actor_id, actor_name, type, detail)
    VALUES (l.id, auth.uid(), nm, 'email_found', 'Email found by Email Finder: ' || p_email ||
      CASE WHEN l.email IS NOT NULL AND l.email <> '' THEN ' (replaced "' || l.email || '")' ELSE '' END);
  RETURN 'applied';
END $$;

CREATE OR REPLACE FUNCTION public.search_leads(p_filters jsonb, p_limit integer DEFAULT 100, p_offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, full_name text, email text, phone text, company text, job_title text, website text, source text, status text, notes text, assigned_to uuid, call_status text, last_call_outcome text, last_called_at timestamp with time zone, created_at timestamp with time zone, follow_up_at timestamp with time zone, follow_up_note text, total_count bigint)
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'extensions'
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
  ELSIF v = 'needs_email' THEN w := w || ' AND l.website IS NOT NULL AND NOT public.is_real_email(l.email)';
  ELSIF v = 'finder_email' THEN w := w || ' AND l.email_source = ''email_finder''';
  ELSIF v = 'finder_not_found' THEN w := w || ' AND l.email_finder_status = ''not_found'''; END IF;
  IF coalesce(p_filters->>'skip_not_found','') = 'true' THEN
    w := w || ' AND l.email_finder_status IS DISTINCT FROM ''not_found''';
  END IF;
  IF coalesce(p_filters->>'require_website','') = 'true' THEN
    w := w || ' AND l.website IS NOT NULL';
  END IF;
  IF coalesce(p_filters->>'require_no_email','') = 'true' THEN
    w := w || ' AND NOT public.is_real_email(l.email)';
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