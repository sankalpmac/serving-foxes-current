ALTER FUNCTION public.norm_phone(text) SET search_path = public;
REVOKE EXECUTE ON FUNCTION public.link_csv_rows(uuid, jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.csv_source_analytics() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.link_csv_rows(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.csv_source_analytics() TO authenticated;