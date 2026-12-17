DROP FUNCTION IF EXISTS public.pick_unassigned_leads(int);
CREATE FUNCTION public.pick_unassigned_leads(p_count int, p_source uuid DEFAULT NULL)
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public
AS $$
  SELECT l.id FROM public.leads l WHERE l.assigned_to IS NULL
    AND (p_source IS NULL OR EXISTS (SELECT 1 FROM public.csv_source_leads c WHERE c.lead_id = l.id AND c.source_id = p_source))
  ORDER BY l.created_at DESC, l.id LIMIT greatest(1, least(p_count, 5000));
$$;
REVOKE EXECUTE ON FUNCTION public.pick_unassigned_leads(int, uuid) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.pick_unassigned_leads(int, uuid) TO authenticated;