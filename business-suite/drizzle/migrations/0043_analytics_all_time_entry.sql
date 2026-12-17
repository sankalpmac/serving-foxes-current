CREATE OR REPLACE FUNCTION public.marketing_analytics_all_time(p_timezone text DEFAULT 'UTC')
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
 SELECT public.marketing_analytics_period(NULL::timestamptz, NULL::timestamptz, p_timezone);
$$;
REVOKE ALL ON FUNCTION public.marketing_analytics_all_time(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.marketing_analytics_all_time(text) TO authenticated, service_role;