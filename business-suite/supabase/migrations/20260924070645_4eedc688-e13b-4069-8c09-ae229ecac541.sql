CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;

CREATE INDEX IF NOT EXISTS leads_created_at_idx ON public.leads (created_at DESC);
CREATE INDEX IF NOT EXISTS leads_assigned_to_idx ON public.leads (assigned_to, created_at DESC);
CREATE INDEX IF NOT EXISTS leads_call_status_idx ON public.leads (call_status);
CREATE INDEX IF NOT EXISTS leads_source_idx ON public.leads (source);
CREATE INDEX IF NOT EXISTS leads_outcome_idx ON public.leads (last_call_outcome);
CREATE INDEX IF NOT EXISTS leads_status_idx ON public.leads (status);
CREATE INDEX IF NOT EXISTS leads_search_trgm_idx ON public.leads USING gin (
  (lower(coalesce(full_name,'') || ' ' || coalesce(email,'') || ' ' || coalesce(phone,'') || ' ' || coalesce(company,'') || ' ' || coalesce(job_title,'') || ' ' || coalesce(notes,''))) extensions.gin_trgm_ops
);
CREATE INDEX IF NOT EXISTS elm_lead_idx ON public.email_list_members (lead_id);
CREATE INDEX IF NOT EXISTS elm_list_idx ON public.email_list_members (list_id);

CREATE OR REPLACE FUNCTION public.search_leads(p_filters jsonb, p_limit int DEFAULT 100, p_offset int DEFAULT 0)
RETURNS TABLE (
  id uuid, full_name text, email text, phone text, company text, job_title text, source text,
  status text, notes text, assigned_to uuid, call_status text, last_call_outcome text,
  last_called_at timestamptz, created_at timestamptz, total_count bigint
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public, extensions
AS $$
  WITH f AS (
    SELECT
      nullif(lower(trim(coalesce(p_filters->>'search',''))),'') AS q,
      coalesce(p_filters->>'assignee','all') AS assignee,
      coalesce(p_filters->>'call_status','all') AS call_status,
      coalesce(p_filters->>'lead_status','all') AS lead_status,
      coalesce(p_filters->>'source','all') AS source,
      coalesce(p_filters->>'outcome','all') AS outcome,
      coalesce(p_filters->>'list','all') AS list,
      coalesce(p_filters->>'contact','all') AS contact,
      coalesce(p_filters->>'called','all') AS called,
      coalesce(p_filters->>'added','all') AS added
  )
  SELECT l.id, l.full_name, l.email, l.phone, l.company, l.job_title, l.source, l.status, l.notes,
         l.assigned_to, l.call_status, l.last_call_outcome, l.last_called_at, l.created_at,
         count(*) OVER () AS total_count
  FROM public.leads l, f
  WHERE (f.assignee = 'all' OR (f.assignee = '__unassigned__' AND l.assigned_to IS NULL)
         OR (f.assignee NOT IN ('all','__unassigned__') AND l.assigned_to::text = f.assignee))
    AND (f.call_status = 'all' OR coalesce(l.call_status,'not_called') = f.call_status)
    AND (f.lead_status = 'all' OR l.status = f.lead_status)
    AND (f.source = 'all' OR coalesce(l.source,'') = f.source)
    AND (f.outcome = 'all' OR coalesce(l.last_call_outcome,'') = f.outcome)
    AND (f.list = 'all'
         OR (f.list = '__in_any__' AND EXISTS (SELECT 1 FROM public.email_list_members m WHERE m.lead_id = l.id))
         OR (f.list = '__in_none__' AND NOT EXISTS (SELECT 1 FROM public.email_list_members m WHERE m.lead_id = l.id))
         OR (f.list NOT IN ('all','__in_any__','__in_none__') AND EXISTS (SELECT 1 FROM public.email_list_members m WHERE m.lead_id = l.id AND m.list_id::text = f.list)))
    AND (f.contact = 'all'
         OR (f.contact = 'has_email' AND l.email IS NOT NULL)
         OR (f.contact = 'no_email' AND l.email IS NULL)
         OR (f.contact IN ('has_phone','callable') AND l.phone IS NOT NULL)
         OR (f.contact = 'no_phone' AND l.phone IS NULL))
    AND (f.called = 'all'
         OR (f.called = 'never' AND l.last_called_at IS NULL)
         OR (f.called = '7' AND l.last_called_at >= now() - interval '7 days')
         OR (f.called = '30' AND l.last_called_at >= now() - interval '30 days')
         OR (f.called = 'stale' AND l.last_called_at < now() - interval '30 days'))
    AND (f.added = 'all'
         OR (f.added = '7' AND l.created_at >= now() - interval '7 days')
         OR (f.added = '30' AND l.created_at >= now() - interval '30 days')
         OR (f.added = 'older' AND l.created_at < now() - interval '30 days'))
    AND (f.q IS NULL OR lower(coalesce(l.full_name,'') || ' ' || coalesce(l.email,'') || ' ' || coalesce(l.phone,'') || ' ' || coalesce(l.company,'') || ' ' || coalesce(l.job_title,'') || ' ' || coalesce(l.notes,'')) LIKE '%' || f.q || '%')
  ORDER BY l.created_at DESC, l.id
  LIMIT greatest(1, least(p_limit, 1000)) OFFSET greatest(0, p_offset);
$$;

CREATE OR REPLACE FUNCTION public.lead_filter_options()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'statuses', coalesce((SELECT jsonb_agg(s ORDER BY s) FROM (SELECT DISTINCT status s FROM public.leads WHERE status IS NOT NULL AND status <> '') x), '[]'::jsonb),
    'sources', coalesce((SELECT jsonb_agg(s ORDER BY s) FROM (SELECT DISTINCT source s FROM public.leads WHERE source IS NOT NULL AND source <> '') x), '[]'::jsonb),
    'outcomes', coalesce((SELECT jsonb_agg(s ORDER BY s) FROM (SELECT DISTINCT last_call_outcome s FROM public.leads WHERE last_call_outcome IS NOT NULL AND last_call_outcome <> '') x), '[]'::jsonb),
    'total', (SELECT count(*) FROM public.leads),
    'unassigned', (SELECT count(*) FROM public.leads WHERE assigned_to IS NULL)
  );
$$;

CREATE OR REPLACE FUNCTION public.lead_caller_stats()
RETURNS TABLE (assigned_to uuid, total bigint, to_call bigint, called bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public
AS $$
  SELECT assigned_to, count(*),
         count(*) FILTER (WHERE call_status = 'assigned'),
         count(*) FILTER (WHERE call_status = 'called')
  FROM public.leads WHERE assigned_to IS NOT NULL GROUP BY assigned_to;
$$;

CREATE OR REPLACE FUNCTION public.email_list_counts()
RETURNS TABLE (list_id uuid, total bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public
AS $$ SELECT list_id, count(*) FROM public.email_list_members GROUP BY list_id; $$;

CREATE OR REPLACE FUNCTION public.pick_unassigned_leads(p_count int)
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public
AS $$
  SELECT id FROM public.leads WHERE assigned_to IS NULL
  ORDER BY created_at DESC, id LIMIT greatest(1, least(p_count, 5000));
$$;

REVOKE EXECUTE ON FUNCTION public.search_leads(jsonb,int,int), public.lead_filter_options(), public.lead_caller_stats(), public.email_list_counts(), public.pick_unassigned_leads(int) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.search_leads(jsonb,int,int), public.lead_filter_options(), public.lead_caller_stats(), public.email_list_counts(), public.pick_unassigned_leads(int) TO authenticated;