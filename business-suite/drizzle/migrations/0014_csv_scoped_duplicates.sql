DROP FUNCTION IF EXISTS public.duplicate_phone_groups(integer, integer);
CREATE FUNCTION public.duplicate_phone_groups(p_limit integer DEFAULT 50, p_offset integer DEFAULT 0, p_source uuid DEFAULT NULL)
RETURNS TABLE(phone_key text, copies bigint, sample_name text, total_groups bigint, total_extra bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only'; END IF;
  RETURN QUERY
  WITH g AS (
    SELECT public.norm_phone(l.phone) k, count(*) c, min(l.full_name) n
    FROM leads l
    WHERE public.norm_phone(l.phone) IS NOT NULL
      AND (p_source IS NULL OR EXISTS (
        SELECT 1 FROM csv_source_leads csl
        JOIN leads l2 ON l2.id = csl.lead_id
        WHERE csl.source_id = p_source
          AND public.norm_phone(l2.phone) = public.norm_phone(l.phone)))
    GROUP BY 1 HAVING count(*) > 1
  )
  SELECT g.k, g.c, g.n, count(*) OVER (), sum(g.c - 1) OVER ()::bigint
  FROM g ORDER BY g.c DESC, g.k LIMIT p_limit OFFSET p_offset;
END $$;

DROP FUNCTION IF EXISTS public.duplicate_group_leads(text);
CREATE FUNCTION public.duplicate_group_leads(p_phone_key text)
RETURNS TABLE(id uuid, full_name text, email text, phone text, company text, website text, source text, status text,
  assigned_to uuid, call_status text, last_call_outcome text, last_called_at timestamptz, follow_up_at timestamptz, created_at timestamptz, csv_labels text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only'; END IF;
  RETURN QUERY SELECT l.id, l.full_name, l.email, l.phone, l.company, l.website, l.source, l.status, l.assigned_to,
    l.call_status, l.last_call_outcome, l.last_called_at, l.follow_up_at, l.created_at,
    COALESCE((SELECT string_agg(cs.label, ', ' ORDER BY cs.label)
      FROM csv_source_leads csl JOIN csv_sources cs ON cs.id = csl.source_id
      WHERE csl.lead_id = l.id), '')
  FROM leads l WHERE public.norm_phone(l.phone) = p_phone_key ORDER BY l.created_at;
END $$;

GRANT EXECUTE ON FUNCTION public.duplicate_phone_groups(integer, integer, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.duplicate_group_leads(text) TO authenticated;