CREATE OR REPLACE FUNCTION public.duplicate_phone_groups(p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
RETURNS TABLE(phone_key text, copies bigint, sample_name text, total_groups bigint, total_extra bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only'; END IF;
  RETURN QUERY
  WITH g AS (
    SELECT public.norm_phone(l.phone) k, count(*) c, min(l.full_name) n
    FROM leads l WHERE public.norm_phone(l.phone) IS NOT NULL
    GROUP BY 1 HAVING count(*) > 1
  )
  SELECT g.k, g.c, g.n, count(*) OVER (), sum(g.c - 1) OVER ()::bigint
  FROM g ORDER BY g.c DESC, g.k LIMIT p_limit OFFSET p_offset;
END $$;