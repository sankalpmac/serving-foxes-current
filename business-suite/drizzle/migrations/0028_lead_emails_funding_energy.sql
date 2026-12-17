ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS funding_email_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS funding_email_sent_by text,
  ADD COLUMN IF NOT EXISTS energy_email_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS energy_email_sent_by text,
  ADD COLUMN IF NOT EXISTS unread_reply_at timestamptz;
CREATE INDEX IF NOT EXISTS leads_unread_reply_idx ON public.leads (unread_reply_at) WHERE unread_reply_at IS NOT NULL;

CREATE TABLE public.email_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL UNIQUE CHECK (kind IN ('funding','energy')),
  sender_email text NOT NULL DEFAULT '',
  sender_name text NOT NULL DEFAULT '',
  subject text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
GRANT SELECT, INSERT, UPDATE ON public.email_templates TO authenticated;
GRANT ALL ON public.email_templates TO service_role;
ALTER TABLE public.email_templates ENABLE ROW LEVEL SECURITY;
CREATE POLICY "approved read email templates" ON public.email_templates FOR SELECT TO authenticated
  USING (public.is_approved(auth.uid()));
CREATE POLICY "admin writes email templates" ON public.email_templates FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE TABLE public.lead_emails (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('funding','energy')),
  sender_email text NOT NULL,
  to_email text NOT NULL,
  subject text NOT NULL,
  body text NOT NULL,
  gmail_message_id text,
  gmail_thread_id text,
  sent_by uuid,
  sent_by_name text,
  sent_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX lead_emails_lead_idx ON public.lead_emails (lead_id, sent_at DESC);
CREATE INDEX lead_emails_thread_idx ON public.lead_emails (gmail_thread_id);
GRANT SELECT ON public.lead_emails TO authenticated;
GRANT ALL ON public.lead_emails TO service_role;
ALTER TABLE public.lead_emails ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read lead emails" ON public.lead_emails FOR SELECT TO authenticated
  USING (public.is_approved(auth.uid()) AND (public.can_view_analytics(auth.uid()) OR public.is_manager(auth.uid())
    OR EXISTS (SELECT 1 FROM public.leads l WHERE l.id = lead_emails.lead_id AND l.assigned_to = auth.uid())));

CREATE TABLE public.lead_email_replies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_email_id uuid REFERENCES public.lead_emails(id) ON DELETE CASCADE,
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  kind text NOT NULL,
  gmail_message_id text NOT NULL UNIQUE,
  gmail_thread_id text,
  from_email text,
  subject text,
  snippet text,
  body text,
  received_at timestamptz NOT NULL DEFAULT now(),
  seen_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX lead_email_replies_lead_idx ON public.lead_email_replies (lead_id, received_at DESC);
GRANT SELECT ON public.lead_email_replies TO authenticated;
GRANT ALL ON public.lead_email_replies TO service_role;
ALTER TABLE public.lead_email_replies ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read lead email replies" ON public.lead_email_replies FOR SELECT TO authenticated
  USING (public.is_approved(auth.uid()) AND (public.can_view_analytics(auth.uid()) OR public.is_manager(auth.uid())
    OR EXISTS (SELECT 1 FROM public.leads l WHERE l.id = lead_email_replies.lead_id AND l.assigned_to = auth.uid())));

CREATE TABLE public.gmail_inbox_state (
  sender_email text PRIMARY KEY,
  last_history_id text,
  last_checked_at timestamptz,
  last_error text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.gmail_inbox_state TO service_role;
ALTER TABLE public.gmail_inbox_state ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.can_email_lead(_lead_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT auth.uid() IS NOT NULL AND public.is_approved(auth.uid()) AND (
    public.is_manager(auth.uid())
    OR EXISTS (SELECT 1 FROM public.leads l WHERE l.id = _lead_id AND l.assigned_to = auth.uid())
  )
$$;
REVOKE ALL ON FUNCTION public.can_email_lead(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_email_lead(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.mark_lead_replies_seen(_lead_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.can_email_lead(_lead_id) THEN RETURN; END IF;
  UPDATE public.leads SET unread_reply_at = NULL WHERE id = _lead_id AND unread_reply_at IS NOT NULL;
  UPDATE public.lead_email_replies SET seen_at = now() WHERE lead_id = _lead_id AND seen_at IS NULL;
END $$;
REVOKE ALL ON FUNCTION public.mark_lead_replies_seen(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_lead_replies_seen(uuid) TO authenticated;

DROP FUNCTION public.search_leads(jsonb, integer, integer);
CREATE FUNCTION public.search_leads(p_filters jsonb DEFAULT '{}'::jsonb, p_limit integer DEFAULT 100, p_offset integer DEFAULT 0)
RETURNS TABLE(id uuid, full_name text, email text, phone text, company text, job_title text, website text, source text, status text, notes text, assigned_to uuid, call_status text, last_call_outcome text, last_called_at timestamp with time zone, created_at timestamp with time zone, follow_up_at timestamp with time zone, follow_up_note text, extra_emails text[], funding_email_sent_at timestamptz, funding_email_sent_by text, energy_email_sent_at timestamptz, energy_email_sent_by text, unread_reply_at timestamptz, total_count bigint)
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
    'SELECT l.id, l.full_name, l.email, l.phone, l.company, l.job_title, l.website, l.source, l.status, l.notes, l.assigned_to, l.call_status, l.last_call_outcome, l.last_called_at, l.created_at, l.follow_up_at, l.follow_up_note, l.extra_emails, l.funding_email_sent_at, l.funding_email_sent_by, l.energy_email_sent_at, l.energy_email_sent_by, l.unread_reply_at, %L::bigint FROM leads l WHERE %s ORDER BY %s LIMIT %s OFFSET %s',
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
 IF p_table NOT IN ('csv_sources','leads','call_logs','lead_events','csv_source_leads','email_lists','email_list_members','work_sessions','performance_targets','email_finder_jobs','email_finder_rows','email_templates','lead_emails','lead_email_replies','hiring_config','candidates') THEN RAISE EXCEPTION 'Unsupported backup table'; END IF;
 IF jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) > 250 THEN RAISE EXCEPTION 'Invalid backup batch'; END IF;
 SELECT k INTO bad_key FROM jsonb_array_elements(p_rows) r CROSS JOIN LATERAL jsonb_object_keys(r) k WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema='public' AND c.table_name=p_table AND c.column_name=k) LIMIT 1;
 IF bad_key IS NOT NULL THEN RAISE EXCEPTION 'Unsupported backup field: %', bad_key; END IF;
 IF p_table='csv_sources' AND EXISTS (SELECT 1 FROM jsonb_array_elements(p_rows) r WHERE r->>'deleting_at' IS NOT NULL) THEN RAISE EXCEPTION 'Cannot restore deleting CSVs'; END IF;
 conflict_keys := CASE WHEN p_table='csv_source_leads' THEN 'source_id,lead_id' ELSE 'id' END;
 EXECUTE format('INSERT INTO public.%I SELECT * FROM jsonb_populate_recordset(NULL::public.%I, $1) ON CONFLICT DO NOTHING', p_table,p_table) USING p_rows;
 GET DIAGNOSTICS n = ROW_COUNT;
 RETURN jsonb_build_object('inserted',n,'skipped',jsonb_array_length(p_rows)-n);
END; $function$;
