CREATE OR REPLACE FUNCTION public.restore_backup_batch(p_table text, p_rows jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE n integer; conflict_keys text; bad_key text;
BEGIN
 IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admin access required'; END IF;
 IF p_table NOT IN ('csv_sources','leads','call_logs','lead_events','csv_source_leads','email_lists','email_list_members','work_sessions','work_status_periods','attendance_violations','performance_targets','email_finder_jobs','email_finder_rows','email_templates','email_inboxes','lead_emails','lead_email_replies','hiring_config','candidates') THEN RAISE EXCEPTION 'Unsupported backup table'; END IF;
 IF jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) > 250 THEN RAISE EXCEPTION 'Invalid backup batch'; END IF;
 SELECT k INTO bad_key FROM jsonb_array_elements(p_rows) r CROSS JOIN LATERAL jsonb_object_keys(r) k WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema='public' AND c.table_name=p_table AND c.column_name=k) LIMIT 1;
 IF bad_key IS NOT NULL THEN RAISE EXCEPTION 'Unsupported backup field: %', bad_key; END IF;
 IF p_table='csv_sources' AND EXISTS (SELECT 1 FROM jsonb_array_elements(p_rows) r WHERE r->>'deleting_at' IS NOT NULL) THEN RAISE EXCEPTION 'Cannot restore deleting CSVs'; END IF;
 conflict_keys := CASE WHEN p_table='csv_source_leads' THEN 'source_id,lead_id' WHEN p_table='email_inboxes' THEN 'kind' ELSE 'id' END;
 EXECUTE format('INSERT INTO public.%I SELECT * FROM jsonb_populate_recordset(NULL::public.%I, $1) ON CONFLICT DO NOTHING', p_table,p_table) USING p_rows;
 GET DIAGNOSTICS n = ROW_COUNT;
 RETURN jsonb_build_object('inserted',n,'skipped',jsonb_array_length(p_rows)-n);
END; $function$;