CREATE TABLE public.lemlist_replies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  activity_id text NOT NULL UNIQUE,
  contact_id text,
  lemlist_lead_id text,
  campaign_id text,
  campaign_name text,
  from_email text,
  to_email text,
  subject text,
  snippet text,
  body text,
  send_user_id text,
  send_user_email text,
  send_user_mailbox_id text,
  created_new_lead boolean NOT NULL DEFAULT false,
  received_at timestamptz NOT NULL,
  seen_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX lemlist_replies_lead_idx ON public.lemlist_replies (lead_id, received_at DESC);
GRANT SELECT ON public.lemlist_replies TO authenticated;
GRANT ALL ON public.lemlist_replies TO service_role;
ALTER TABLE public.lemlist_replies ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read lemlist replies" ON public.lemlist_replies FOR SELECT TO authenticated
  USING (public.is_approved(auth.uid()) AND (public.can_view_analytics(auth.uid()) OR public.is_manager(auth.uid())
    OR EXISTS (SELECT 1 FROM public.leads l WHERE l.id = lemlist_replies.lead_id AND l.assigned_to = auth.uid())));

CREATE TABLE public.lemlist_sent (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  reply_id uuid REFERENCES public.lemlist_replies(id) ON DELETE SET NULL,
  from_email text,
  to_email text,
  subject text,
  body text NOT NULL,
  sent_by uuid,
  sent_by_name text,
  sent_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX lemlist_sent_lead_idx ON public.lemlist_sent (lead_id, sent_at DESC);
GRANT SELECT ON public.lemlist_sent TO authenticated;
GRANT ALL ON public.lemlist_sent TO service_role;
ALTER TABLE public.lemlist_sent ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read lemlist sent" ON public.lemlist_sent FOR SELECT TO authenticated
  USING (public.is_approved(auth.uid()) AND (public.can_view_analytics(auth.uid()) OR public.is_manager(auth.uid())
    OR EXISTS (SELECT 1 FROM public.leads l WHERE l.id = lemlist_sent.lead_id AND l.assigned_to = auth.uid())));

CREATE TABLE public.lemlist_sync_state (
  id text PRIMARY KEY DEFAULT 'main',
  last_activity_at timestamptz,
  last_checked_at timestamptz,
  last_error text,
  replies_imported integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.lemlist_sync_state TO authenticated;
GRANT ALL ON public.lemlist_sync_state TO service_role;
ALTER TABLE public.lemlist_sync_state ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admins read lemlist sync state" ON public.lemlist_sync_state FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

CREATE OR REPLACE FUNCTION public.lemlist_match_lead(_email text)
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE found uuid; e text := lower(trim(coalesce(_email, '')));
BEGIN
  IF e = '' THEN RETURN NULL; END IF;
  SELECT l.id INTO found FROM public.leads l WHERE lower(l.email) = e
    ORDER BY (l.assigned_to IS NOT NULL) DESC, l.created_at LIMIT 1;
  IF found IS NULL THEN
    SELECT l.id INTO found FROM public.leads l
      WHERE EXISTS (SELECT 1 FROM unnest(l.extra_emails) x WHERE lower(x) = e)
      ORDER BY (l.assigned_to IS NOT NULL) DESC, l.created_at LIMIT 1;
  END IF;
  RETURN found;
END $$;
REVOKE ALL ON FUNCTION public.lemlist_match_lead(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lemlist_match_lead(text) TO service_role;

CREATE OR REPLACE FUNCTION public.mark_lead_replies_seen(_lead_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.can_email_lead(_lead_id) THEN RETURN; END IF;
  UPDATE public.leads SET unread_reply_at = NULL WHERE id = _lead_id AND unread_reply_at IS NOT NULL;
  UPDATE public.lead_email_replies SET seen_at = now() WHERE lead_id = _lead_id AND seen_at IS NULL;
  UPDATE public.lemlist_replies SET seen_at = now() WHERE lead_id = _lead_id AND seen_at IS NULL;
END $$;
REVOKE ALL ON FUNCTION public.mark_lead_replies_seen(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_lead_replies_seen(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.restore_backup_batch(p_table text, p_rows jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE n integer; conflict_keys text; bad_key text;
BEGIN
 IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admin access required'; END IF;
 IF p_table NOT IN ('csv_sources','leads','call_logs','lead_events','csv_source_leads','email_lists','email_list_members','work_sessions','work_status_periods','attendance_violations','performance_targets','email_finder_jobs','email_finder_rows','email_templates','email_inboxes','lead_emails','lead_email_replies','lemlist_replies','lemlist_sent','hiring_config','candidates') THEN RAISE EXCEPTION 'Unsupported backup table'; END IF;
 IF jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) > 250 THEN RAISE EXCEPTION 'Invalid backup batch'; END IF;
 SELECT k INTO bad_key FROM jsonb_array_elements(p_rows) r CROSS JOIN LATERAL jsonb_object_keys(r) k WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema='public' AND c.table_name=p_table AND c.column_name=k) LIMIT 1;
 IF bad_key IS NOT NULL THEN RAISE EXCEPTION 'Unsupported backup field: %', bad_key; END IF;
 IF p_table='csv_sources' AND EXISTS (SELECT 1 FROM jsonb_array_elements(p_rows) r WHERE r->>'deleting_at' IS NOT NULL) THEN RAISE EXCEPTION 'Cannot restore deleting CSVs'; END IF;
 conflict_keys := CASE WHEN p_table='csv_source_leads' THEN 'source_id,lead_id' WHEN p_table='email_inboxes' THEN 'kind' ELSE 'id' END;
 EXECUTE format('INSERT INTO public.%I SELECT * FROM jsonb_populate_recordset(NULL::public.%I, $1) ON CONFLICT DO NOTHING', p_table,p_table) USING p_rows;
 GET DIAGNOSTICS n = ROW_COUNT;
 RETURN jsonb_build_object('inserted',n,'skipped',jsonb_array_length(p_rows)-n);
END; $function$;