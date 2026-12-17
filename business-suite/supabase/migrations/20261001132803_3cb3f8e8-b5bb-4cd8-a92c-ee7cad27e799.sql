CREATE OR REPLACE FUNCTION public.norm_phone(p text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN length(d) >= 7 THEN right(d, 10) ELSE NULL END FROM (SELECT regexp_replace(coalesce(p,''), '\D', '', 'g') d) x $$;

CREATE INDEX IF NOT EXISTS leads_norm_phone_idx ON public.leads (public.norm_phone(phone));
CREATE INDEX IF NOT EXISTS leads_lower_email_idx ON public.leads (lower(email));

CREATE TABLE public.csv_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label text NOT NULL,
  file_name text,
  total_rows integer NOT NULL DEFAULT 0,
  matched_rows integer NOT NULL DEFAULT 0,
  created_rows integer NOT NULL DEFAULT 0,
  unmatched_rows integer NOT NULL DEFAULT 0,
  duplicate_rows integer NOT NULL DEFAULT 0,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.csv_sources TO authenticated;
GRANT ALL ON public.csv_sources TO service_role;
ALTER TABLE public.csv_sources ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin manages csv sources" ON public.csv_sources FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE TRIGGER csv_sources_updated_at BEFORE UPDATE ON public.csv_sources FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.csv_source_leads (
  source_id uuid NOT NULL REFERENCES public.csv_sources(id) ON DELETE CASCADE,
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (source_id, lead_id)
);
CREATE INDEX csv_source_leads_lead_idx ON public.csv_source_leads(lead_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.csv_source_leads TO authenticated;
GRANT ALL ON public.csv_source_leads TO service_role;
ALTER TABLE public.csv_source_leads ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin manages csv source leads" ON public.csv_source_leads FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));

-- Link CSV rows to existing leads by phone, falling back to email. Returns indexes of unmatched rows.
CREATE OR REPLACE FUNCTION public.link_csv_rows(p_source uuid, p_rows jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE res jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
  WITH r AS (
    SELECT (x->>'i')::int i, public.norm_phone(x->>'p') p, lower(nullif(trim(x->>'e'),'')) e
    FROM jsonb_array_elements(p_rows) x
  ), m AS (
    SELECT r.i, coalesce(
      (SELECT l.id FROM leads l WHERE r.p IS NOT NULL AND public.norm_phone(l.phone) = r.p ORDER BY l.created_at LIMIT 1),
      (SELECT l.id FROM leads l WHERE r.e IS NOT NULL AND lower(l.email) = r.e ORDER BY l.created_at LIMIT 1)) lead_id
    FROM r
  ), ins AS (
    INSERT INTO csv_source_leads(source_id, lead_id)
    SELECT DISTINCT p_source, lead_id FROM m WHERE lead_id IS NOT NULL
    ON CONFLICT DO NOTHING RETURNING 1
  )
  SELECT jsonb_build_object(
    'matched', (SELECT count(*) FROM m WHERE lead_id IS NOT NULL),
    'unmatched', coalesce((SELECT jsonb_agg(i) FROM m WHERE lead_id IS NULL), '[]'::jsonb),
    'linked', (SELECT count(*) FROM ins)) INTO res;
  RETURN res;
END $$;

CREATE OR REPLACE FUNCTION public.csv_source_analytics()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE r jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
  SELECT coalesce(jsonb_agg(row_to_json(t) ORDER BY t.created_at DESC), '[]'::jsonb) INTO r FROM (
    SELECT s.id, s.label, s.file_name, s.created_at, s.total_rows, s.matched_rows, s.created_rows, s.unmatched_rows, s.duplicate_rows,
      count(l.id) leads,
      count(l.id) FILTER (WHERE l.assigned_to IS NOT NULL) assigned,
      count(l.id) FILTER (WHERE l.last_called_at IS NOT NULL OR l.last_call_outcome IS NOT NULL) called,
      count(l.id) FILTER (WHERE l.last_call_outcome IN ('interested','not interested','callback')) connected,
      count(l.id) FILTER (WHERE l.last_call_outcome = 'interested') interested,
      count(l.id) FILTER (WHERE l.last_call_outcome = 'wrong number') wrong_number,
      count(l.id) FILTER (WHERE public.norm_phone(l.phone) IS NOT NULL) has_phone,
      count(l.id) FILTER (WHERE l.email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$') has_email,
      count(l.id) FILTER (WHERE EXISTS (SELECT 1 FROM csv_source_leads o WHERE o.lead_id = l.id AND o.source_id <> s.id)) overlap,
      (SELECT coalesce(jsonb_object_agg(o, c), '{}') FROM (
        SELECT coalesce(l2.last_call_outcome,'not called yet') o, count(*) c
        FROM csv_source_leads sl2 JOIN leads l2 ON l2.id = sl2.lead_id WHERE sl2.source_id = s.id GROUP BY 1) z) outcomes
    FROM csv_sources s
    LEFT JOIN csv_source_leads sl ON sl.source_id = s.id
    LEFT JOIN leads l ON l.id = sl.lead_id
    GROUP BY s.id
  ) t;
  RETURN r;
END $$;