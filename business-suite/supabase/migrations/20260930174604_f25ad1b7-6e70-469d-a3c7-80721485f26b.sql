-- Faster RLS: evaluate role checks once per query instead of once per row
DROP POLICY IF EXISTS "admin manages leads" ON public.leads;
CREATE POLICY "admin manages leads" ON public.leads FOR ALL TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)))
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
DROP POLICY IF EXISTS "caller reads assigned leads" ON public.leads;
CREATE POLICY "caller reads assigned leads" ON public.leads FOR SELECT TO authenticated
  USING ((SELECT public.is_approved((SELECT auth.uid()))) AND assigned_to = (SELECT auth.uid()));
DROP POLICY IF EXISTS "caller updates assigned leads" ON public.leads;
CREATE POLICY "caller updates assigned leads" ON public.leads FOR UPDATE TO authenticated
  USING ((SELECT public.is_approved((SELECT auth.uid()))) AND assigned_to = (SELECT auth.uid()))
  WITH CHECK (assigned_to = (SELECT auth.uid()));
DROP POLICY IF EXISTS "admin manages list members" ON public.email_list_members;
CREATE POLICY "admin manages list members" ON public.email_list_members FOR ALL TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)))
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));

CREATE INDEX IF NOT EXISTS leads_created_id_idx ON public.leads (created_at DESC, id);

-- Page query no longer counts/sorts every row via a window function
CREATE OR REPLACE FUNCTION public.search_leads(p_filters jsonb, p_limit integer DEFAULT 100, p_offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, full_name text, email text, phone text, company text, job_title text, source text, status text, notes text, assigned_to uuid, call_status text, last_call_outcome text, last_called_at timestamp with time zone, created_at timestamp with time zone, total_count bigint)
 LANGUAGE sql STABLE SET search_path TO 'public', 'extensions'
AS $function$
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
  ),
  m AS (
    SELECT l.* FROM public.leads l, f
    WHERE (f.assignee = 'all' OR (f.assignee = '__unassigned__' AND l.assigned_to IS NULL)
           OR (f.assignee NOT IN ('all','__unassigned__') AND l.assigned_to::text = f.assignee))
      AND (f.call_status = 'all' OR coalesce(l.call_status,'not_called') = f.call_status)
      AND (f.lead_status = 'all' OR l.status = f.lead_status)
      AND (f.source = 'all' OR coalesce(l.source,'') = f.source)
      AND (f.outcome = 'all' OR coalesce(l.last_call_outcome,'') = f.outcome)
      AND (f.list = 'all'
           OR (f.list = '__in_any__' AND EXISTS (SELECT 1 FROM public.email_list_members x WHERE x.lead_id = l.id))
           OR (f.list = '__in_none__' AND NOT EXISTS (SELECT 1 FROM public.email_list_members x WHERE x.lead_id = l.id))
           OR (f.list NOT IN ('all','__in_any__','__in_none__') AND EXISTS (SELECT 1 FROM public.email_list_members x WHERE x.lead_id = l.id AND x.list_id::text = f.list)))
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
  ),
  tot AS (SELECT count(*) AS c FROM m)
  SELECT p.id, p.full_name, p.email, p.phone, p.company, p.job_title, p.source, p.status, p.notes,
         p.assigned_to, p.call_status, p.last_call_outcome, p.last_called_at, p.created_at, tot.c
  FROM (SELECT * FROM m ORDER BY m.created_at DESC, m.id
        LIMIT greatest(1, least(p_limit, 1000)) OFFSET greatest(0, p_offset)) p, tot
  ORDER BY p.created_at DESC, p.id;
$function$;

-- Filter dropdown values via fast index skip-scans
CREATE OR REPLACE FUNCTION public.lead_filter_options()
 RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public'
AS $function$
  WITH RECURSIVE
  st AS (SELECT min(status) v FROM leads WHERE status > '' UNION ALL SELECT (SELECT min(status) FROM leads WHERE status > st.v) FROM st WHERE st.v IS NOT NULL),
  so AS (SELECT min(source) v FROM leads WHERE source > '' UNION ALL SELECT (SELECT min(source) FROM leads WHERE source > so.v) FROM so WHERE so.v IS NOT NULL),
  oc AS (SELECT min(last_call_outcome) v FROM leads WHERE last_call_outcome > '' UNION ALL SELECT (SELECT min(last_call_outcome) FROM leads WHERE last_call_outcome > oc.v) FROM oc WHERE oc.v IS NOT NULL)
  SELECT jsonb_build_object(
    'statuses', coalesce((SELECT jsonb_agg(v ORDER BY v) FROM st WHERE v IS NOT NULL), '[]'::jsonb),
    'sources', coalesce((SELECT jsonb_agg(v ORDER BY v) FROM so WHERE v IS NOT NULL), '[]'::jsonb),
    'outcomes', coalesce((SELECT jsonb_agg(v ORDER BY v) FROM oc WHERE v IS NOT NULL), '[]'::jsonb),
    'total', (SELECT count(*) FROM leads),
    'unassigned', (SELECT count(*) FROM leads WHERE assigned_to IS NULL)
  );
$function$;

CREATE INDEX IF NOT EXISTS leads_unassigned_idx ON public.leads (created_at DESC, id) WHERE assigned_to IS NULL;
ANALYZE public.leads;