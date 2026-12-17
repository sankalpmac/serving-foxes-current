ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS phone_type text,
  ADD COLUMN IF NOT EXISTS ch_status text,
  ADD COLUMN IF NOT EXISTS ch_number text,
  ADD COLUMN IF NOT EXISTS parser_score numeric,
  ADD COLUMN IF NOT EXISTS parser_route text;

CREATE OR REPLACE FUNCTION public.follow_up_import_phones(p_phones text[])
RETURNS SETOF text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT DISTINCT public.norm_phone(l.phone) FROM leads l
  WHERE public.is_manager(auth.uid())
    AND (l.follow_up_at IS NOT NULL OR lower(coalesce(l.last_call_outcome,'')) IN ('callback','interested'))
    AND public.norm_phone(l.phone) = ANY (SELECT public.norm_phone(x) FROM unnest(p_phones) x);
$$;
REVOKE EXECUTE ON FUNCTION public.follow_up_import_phones(text[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.follow_up_import_phones(text[]) TO authenticated, service_role;