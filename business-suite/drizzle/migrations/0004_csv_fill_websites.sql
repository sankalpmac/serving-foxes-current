CREATE OR REPLACE FUNCTION public.link_csv_rows(p_source uuid, p_rows jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE res jsonb; filled int := 0;
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
  CREATE TEMP TABLE IF NOT EXISTS _csv_rows (i int, p text, e text, w text, lead_id uuid) ON COMMIT DROP;
  TRUNCATE _csv_rows;
  INSERT INTO _csv_rows(i, p, e, w)
    SELECT (x->>'i')::int, public.norm_phone(x->>'p'), lower(nullif(trim(x->>'e'),'')), nullif(trim(x->>'w'),'')
    FROM jsonb_array_elements(p_rows) x;
  UPDATE _csv_rows r SET lead_id = m.id
    FROM (SELECT DISTINCT ON (public.norm_phone(l.phone)) public.norm_phone(l.phone) np, l.id
          FROM leads l WHERE public.norm_phone(l.phone) IN (SELECT p FROM _csv_rows WHERE p IS NOT NULL)) m
    WHERE m.np = r.p;
  UPDATE _csv_rows r SET lead_id = m.id
    FROM (SELECT DISTINCT ON (lower(l.email)) lower(l.email) le, l.id
          FROM leads l WHERE lower(l.email) IN (SELECT e FROM _csv_rows WHERE lead_id IS NULL AND e IS NOT NULL)) m
    WHERE r.lead_id IS NULL AND m.le = r.e;
  WITH src AS (SELECT DISTINCT ON (lead_id) lead_id, w FROM _csv_rows WHERE lead_id IS NOT NULL AND w IS NOT NULL ORDER BY lead_id, i),
  upd AS (UPDATE leads l SET website = src.w FROM src
          WHERE l.id = src.lead_id AND (l.website IS NULL OR trim(l.website) = '') RETURNING l.id)
  SELECT count(*) INTO filled FROM upd;
  INSERT INTO csv_source_leads(source_id, lead_id)
    SELECT DISTINCT p_source, lead_id FROM _csv_rows WHERE lead_id IS NOT NULL
    ON CONFLICT DO NOTHING;
  SELECT jsonb_build_object(
    'matched', count(*) FILTER (WHERE lead_id IS NOT NULL),
    'websites_filled', filled,
    'unmatched', coalesce(jsonb_agg(i) FILTER (WHERE lead_id IS NULL), '[]'::jsonb)) INTO res FROM _csv_rows;
  RETURN res;
END $$;
REVOKE EXECUTE ON FUNCTION public.link_csv_rows(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.link_csv_rows(uuid, jsonb) TO authenticated;