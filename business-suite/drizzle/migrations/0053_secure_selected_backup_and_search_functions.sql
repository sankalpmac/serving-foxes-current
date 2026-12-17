CREATE OR REPLACE FUNCTION public.restore_backup_batch(p_table text, p_rows jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE n integer; bad_key text;
BEGIN
 IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admin access required'; END IF;
 IF p_table IS NULL OR p_table NOT IN ('csv_sources','leads','call_logs','lead_events','csv_source_leads','email_lists','email_list_members','work_sessions','work_status_periods','attendance_violations','performance_targets','email_finder_jobs','email_finder_rows','email_templates','email_inboxes','lead_emails','lead_email_replies','lemlist_replies','lemlist_sent','hiring_config','candidates') THEN RAISE EXCEPTION 'Unsupported backup table'; END IF;
 IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) > 250 THEN RAISE EXCEPTION 'Invalid backup batch'; END IF;
 SELECT k INTO bad_key FROM jsonb_array_elements(p_rows) r CROSS JOIN LATERAL jsonb_object_keys(r) k WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema='public' AND c.table_name=p_table AND c.column_name=k) LIMIT 1;
 IF bad_key IS NOT NULL THEN RAISE EXCEPTION 'Unsupported backup field: %', bad_key; END IF;
 IF p_table='csv_sources' AND EXISTS (SELECT 1 FROM jsonb_array_elements(p_rows) r WHERE r->>'deleting_at' IS NOT NULL) THEN RAISE EXCEPTION 'Cannot restore deleting CSVs'; END IF;
 CASE p_table
 WHEN 'csv_sources' THEN INSERT INTO public.csv_sources SELECT * FROM jsonb_populate_recordset(NULL::public.csv_sources,p_rows) ON CONFLICT DO NOTHING;
 WHEN 'leads' THEN INSERT INTO public.leads SELECT * FROM jsonb_populate_recordset(NULL::public.leads,p_rows) ON CONFLICT DO NOTHING;
 WHEN 'call_logs' THEN INSERT INTO public.call_logs SELECT * FROM jsonb_populate_recordset(NULL::public.call_logs,p_rows) ON CONFLICT DO NOTHING;
 WHEN 'lead_events' THEN INSERT INTO public.lead_events SELECT * FROM jsonb_populate_recordset(NULL::public.lead_events,p_rows) ON CONFLICT DO NOTHING;
 WHEN 'csv_source_leads' THEN INSERT INTO public.csv_source_leads SELECT * FROM jsonb_populate_recordset(NULL::public.csv_source_leads,p_rows) ON CONFLICT DO NOTHING;
 WHEN 'email_lists' THEN INSERT INTO public.email_lists SELECT * FROM jsonb_populate_recordset(NULL::public.email_lists,p_rows) ON CONFLICT DO NOTHING;
 WHEN 'email_list_members' THEN INSERT INTO public.email_list_members SELECT * FROM jsonb_populate_recordset(NULL::public.email_list_members,p_rows) ON CONFLICT DO NOTHING;
 WHEN 'work_sessions' THEN INSERT INTO public.work_sessions SELECT * FROM jsonb_populate_recordset(NULL::public.work_sessions,p_rows) ON CONFLICT DO NOTHING;
 WHEN 'work_status_periods' THEN INSERT INTO public.work_status_periods SELECT * FROM jsonb_populate_recordset(NULL::public.work_status_periods,p_rows) ON CONFLICT DO NOTHING;
 WHEN 'attendance_violations' THEN INSERT INTO public.attendance_violations SELECT * FROM jsonb_populate_recordset(NULL::public.attendance_violations,p_rows) ON CONFLICT DO NOTHING;
 WHEN 'performance_targets' THEN INSERT INTO public.performance_targets SELECT * FROM jsonb_populate_recordset(NULL::public.performance_targets,p_rows) ON CONFLICT DO NOTHING;
 WHEN 'email_finder_jobs' THEN INSERT INTO public.email_finder_jobs SELECT * FROM jsonb_populate_recordset(NULL::public.email_finder_jobs,p_rows) ON CONFLICT DO NOTHING;
 WHEN 'email_finder_rows' THEN INSERT INTO public.email_finder_rows SELECT * FROM jsonb_populate_recordset(NULL::public.email_finder_rows,p_rows) ON CONFLICT DO NOTHING;
 WHEN 'email_templates' THEN INSERT INTO public.email_templates SELECT * FROM jsonb_populate_recordset(NULL::public.email_templates,p_rows) ON CONFLICT DO NOTHING;
 WHEN 'email_inboxes' THEN INSERT INTO public.email_inboxes SELECT * FROM jsonb_populate_recordset(NULL::public.email_inboxes,p_rows) ON CONFLICT DO NOTHING;
 WHEN 'lead_emails' THEN INSERT INTO public.lead_emails SELECT * FROM jsonb_populate_recordset(NULL::public.lead_emails,p_rows) ON CONFLICT DO NOTHING;
 WHEN 'lead_email_replies' THEN INSERT INTO public.lead_email_replies SELECT * FROM jsonb_populate_recordset(NULL::public.lead_email_replies,p_rows) ON CONFLICT DO NOTHING;
 WHEN 'lemlist_replies' THEN INSERT INTO public.lemlist_replies SELECT * FROM jsonb_populate_recordset(NULL::public.lemlist_replies,p_rows) ON CONFLICT DO NOTHING;
 WHEN 'lemlist_sent' THEN INSERT INTO public.lemlist_sent SELECT * FROM jsonb_populate_recordset(NULL::public.lemlist_sent,p_rows) ON CONFLICT DO NOTHING;
 WHEN 'hiring_config' THEN INSERT INTO public.hiring_config SELECT * FROM jsonb_populate_recordset(NULL::public.hiring_config,p_rows) ON CONFLICT DO NOTHING;
 WHEN 'candidates' THEN INSERT INTO public.candidates SELECT * FROM jsonb_populate_recordset(NULL::public.candidates,p_rows) ON CONFLICT DO NOTHING;
 ELSE RAISE EXCEPTION 'Unsupported backup table'; END CASE;
 GET DIAGNOSTICS n = ROW_COUNT;
 RETURN jsonb_build_object('inserted',n,'skipped',jsonb_array_length(p_rows)-n);
END $$;
ALTER FUNCTION public.search_leads(jsonb,integer,integer) SECURITY INVOKER;
REVOKE EXECUTE ON FUNCTION public.search_leads(jsonb,integer,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.search_leads(jsonb,integer,integer) TO authenticated,service_role;