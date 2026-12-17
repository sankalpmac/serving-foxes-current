CREATE OR REPLACE FUNCTION public.lead_email_health()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public SET statement_timeout = '60s' AS $$
DECLARE r jsonb; f jsonb;
BEGIN
  IF NOT has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'not allowed'; END IF;
  SELECT jsonb_build_object(
    'total', count(*),
    'real_email', count(*) FILTER (WHERE is_real_email(email)),
    'junk_email', count(*) FILTER (WHERE coalesce(btrim(email),'') <> '' AND NOT is_real_email(email)),
    'empty_email', count(*) FILTER (WHERE coalesce(btrim(email),'') = ''),
    'with_website', count(*) FILTER (WHERE coalesce(btrim(website),'') <> ''),
    'no_website_no_email', count(*) FILTER (WHERE coalesce(btrim(website),'') = '' AND NOT coalesce(is_real_email(email),false)),
    'finder_ready', count(*) FILTER (WHERE coalesce(btrim(website),'') <> '' AND NOT coalesce(is_real_email(email),false)),
    'never_checked', count(*) FILTER (WHERE coalesce(btrim(website),'') <> '' AND NOT coalesce(is_real_email(email),false) AND email_finder_status IS NULL),
    'found', count(*) FILTER (WHERE email_finder_status = 'applied'),
    'not_found', count(*) FILTER (WHERE email_finder_status = 'not_found'),
    'with_extra_emails', count(*) FILTER (WHERE cardinality(extra_emails) > 0)
  ) INTO r FROM leads;
  SELECT jsonb_build_object(
    'unreachable', count(*) FILTER (WHERE status = 'failed'),
    'awaiting_review', count(*) FILTER (WHERE status = 'done' AND cardinality(emails) > 0 AND applied_email IS NULL),
    'in_queue', count(*) FILTER (WHERE status IN ('pending','processing'))
  ) INTO f FROM (
    SELECT DISTINCT ON (lead_id) status, emails, applied_email FROM email_finder_rows
    WHERE lead_id IS NOT NULL ORDER BY lead_id, created_at DESC
  ) x;
  RETURN r || f;
END $$;
GRANT EXECUTE ON FUNCTION public.lead_email_health() TO authenticated;