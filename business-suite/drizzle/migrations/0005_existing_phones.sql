CREATE OR REPLACE FUNCTION public.existing_phones(p_phones text[])
RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT DISTINCT public.norm_phone(l.phone) FROM leads l
  WHERE public.has_role(auth.uid(),'admin')
    AND public.norm_phone(l.phone) = ANY (SELECT public.norm_phone(x) FROM unnest(p_phones) x);
$$;
REVOKE EXECUTE ON FUNCTION public.existing_phones(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.existing_phones(text[]) TO authenticated;