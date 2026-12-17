-- Several admin-made templates per inbox; the inbox (address + sender name) now lives in email_inboxes.
-- email_templates.sender_email / sender_name are kept only so older backups still restore; the app no longer reads them.
CREATE TABLE public.email_inboxes (
  kind text PRIMARY KEY CHECK (kind IN ('funding','energy')),
  sender_email text NOT NULL DEFAULT '',
  sender_name text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
GRANT SELECT, INSERT, UPDATE ON public.email_inboxes TO authenticated;
GRANT ALL ON public.email_inboxes TO service_role;
ALTER TABLE public.email_inboxes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "approved read email inboxes" ON public.email_inboxes FOR SELECT TO authenticated
  USING (public.is_approved(auth.uid()));
CREATE POLICY "admin writes email inboxes" ON public.email_inboxes FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
INSERT INTO public.email_inboxes (kind, sender_email, sender_name, updated_at, updated_by)
  SELECT kind, sender_email, sender_name, updated_at, updated_by FROM public.email_templates
  ON CONFLICT (kind) DO NOTHING;

ALTER TABLE public.email_templates DROP CONSTRAINT IF EXISTS email_templates_kind_key;
ALTER TABLE public.email_templates
  ADD COLUMN IF NOT EXISTS name text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
UPDATE public.email_templates SET name = CASE kind WHEN 'funding' THEN 'Funding email 1' ELSE 'Energy email 1' END WHERE name = '';
CREATE INDEX IF NOT EXISTS email_templates_kind_idx ON public.email_templates (kind, sort_order, created_at);
GRANT DELETE ON public.email_templates TO authenticated;

ALTER TABLE public.lead_emails
  ADD COLUMN IF NOT EXISTS template_id uuid REFERENCES public.email_templates(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS template_name text;
UPDATE public.lead_emails e SET template_id = t.id, template_name = t.name
  FROM public.email_templates t WHERE t.kind = e.kind AND e.template_id IS NULL;
-- Each template goes to a lead at most once.
CREATE UNIQUE INDEX IF NOT EXISTS lead_emails_lead_template_uniq ON public.lead_emails (lead_id, template_id) WHERE template_id IS NOT NULL;

ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS funding_email_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS energy_email_count integer NOT NULL DEFAULT 0;
UPDATE public.leads l SET
  funding_email_count = (SELECT count(*) FROM public.lead_emails e WHERE e.lead_id = l.id AND e.kind = 'funding'),
  energy_email_count = (SELECT count(*) FROM public.lead_emails e WHERE e.lead_id = l.id AND e.kind = 'energy')
  WHERE l.id IN (SELECT lead_id FROM public.lead_emails);

DROP FUNCTION public.search_leads(jsonb, integer, integer);
CREATE FUNCTION public.search_leads(p_filters jsonb DEFAULT '{}'::jsonb, p_limit integer DEFAULT 100, p_offset integer DEFAULT 0)
RETURNS TABLE(id uuid, full_name text, email text, phone text, company text, job_title text, website text, source text, status text, notes text, assigned_to uuid, call_status text, last_call_outcome text, last_called_at timestamp with time zone, created_at timestamp with time zone, follow_up_at timestamp with time zone, follow_up_note text, extra_emails text[], funding_email_sent_at timestamptz, funding_email_sent_by text, energy_email_sent_at timestamptz, energy_email_sent_by text, unread_reply_at timestamptz, funding_email_count integer, energy_email_count integer, total_count bigint)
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
  IF NOT public.is_manager(uid) THEN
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
  ELSIF v = 'finder_not_found' THEN w := w || ' AND l.email_finder_status = ''not_found''';
  ELSIF v = 'unread_reply' THEN w := w || ' AND l.unread_reply_at IS NOT NULL';
  ELSIF v = 'funding_sent' THEN w := w || ' AND l.funding_email_sent_at IS NOT NULL';
  ELSIF v = 'energy_sent' THEN w := w || ' AND l.energy_email_sent_at IS NOT NULL'; END IF;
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
  ELSIF v = 'follow_up' THEN ord := 'l.follow_up_at ASC NULLS LAST, l.id';
  ELSIF v = 'reply' THEN ord := 'l.unread_reply_at DESC NULLS LAST, l.id'; END IF;
  EXECUTE format('SELECT count(*) FROM leads l WHERE %s', w) INTO total;
  RETURN QUERY EXECUTE format(
    'SELECT l.id, l.full_name, l.email, l.phone, l.company, l.job_title, l.website, l.source, l.status, l.notes, l.assigned_to, l.call_status, l.last_call_outcome, l.last_called_at, l.created_at, l.follow_up_at, l.follow_up_note, l.extra_emails, l.funding_email_sent_at, l.funding_email_sent_by, l.energy_email_sent_at, l.energy_email_sent_by, l.unread_reply_at, l.funding_email_count, l.energy_email_count, %L::bigint FROM leads l WHERE %s ORDER BY %s LIMIT %s OFFSET %s',
    total, w, ord, p_limit, p_offset);
END;
$function$;
GRANT EXECUTE ON FUNCTION public.search_leads(jsonb, integer, integer) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.restore_backup_batch(p_table text, p_rows jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE n integer; conflict_keys text; bad_key text;
BEGIN
 IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admin access required'; END IF;
 IF p_table NOT IN ('csv_sources','leads','call_logs','lead_events','csv_source_leads','email_lists','email_list_members','work_sessions','performance_targets','email_finder_jobs','email_finder_rows','email_templates','email_inboxes','lead_emails','lead_email_replies','hiring_config','candidates') THEN RAISE EXCEPTION 'Unsupported backup table'; END IF;
 IF jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) > 250 THEN RAISE EXCEPTION 'Invalid backup batch'; END IF;
 SELECT k INTO bad_key FROM jsonb_array_elements(p_rows) r CROSS JOIN LATERAL jsonb_object_keys(r) k WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema='public' AND c.table_name=p_table AND c.column_name=k) LIMIT 1;
 IF bad_key IS NOT NULL THEN RAISE EXCEPTION 'Unsupported backup field: %', bad_key; END IF;
 IF p_table='csv_sources' AND EXISTS (SELECT 1 FROM jsonb_array_elements(p_rows) r WHERE r->>'deleting_at' IS NOT NULL) THEN RAISE EXCEPTION 'Cannot restore deleting CSVs'; END IF;
 conflict_keys := CASE WHEN p_table='csv_source_leads' THEN 'source_id,lead_id' WHEN p_table='email_inboxes' THEN 'kind' ELSE 'id' END;
 EXECUTE format('INSERT INTO public.%I SELECT * FROM jsonb_populate_recordset(NULL::public.%I, $1) ON CONFLICT DO NOTHING', p_table,p_table) USING p_rows;
 GET DIAGNOSTICS n = ROW_COUNT;
 RETURN jsonb_build_object('inserted',n,'skipped',jsonb_array_length(p_rows)-n);
END; $function$;