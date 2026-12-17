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
  SELECT g.k, g.c, g.n, count(*) OVER (), sum(g.c - 1) OVER ()
  FROM g ORDER BY g.c DESC, g.k LIMIT p_limit OFFSET p_offset;
END $$;

CREATE OR REPLACE FUNCTION public.duplicate_group_leads(p_phone_key text)
RETURNS TABLE(id uuid, full_name text, email text, phone text, company text, website text, source text, status text,
  assigned_to uuid, call_status text, last_call_outcome text, last_called_at timestamptz, follow_up_at timestamptz, created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admins only'; END IF;
  RETURN QUERY SELECT l.id, l.full_name, l.email, l.phone, l.company, l.website, l.source, l.status, l.assigned_to,
    l.call_status, l.last_call_outcome, l.last_called_at, l.follow_up_at, l.created_at
  FROM leads l WHERE public.norm_phone(l.phone) = p_phone_key ORDER BY l.created_at;
END $$;

GRANT EXECUTE ON FUNCTION public.duplicate_phone_groups(integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.duplicate_group_leads(text) TO authenticated;