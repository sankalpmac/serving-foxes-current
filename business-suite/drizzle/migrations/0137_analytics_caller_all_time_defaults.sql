ALTER FUNCTION public.analytics_caller_leads(uuid,text,timestamptz,timestamptz,integer) RENAME TO analytics_caller_leads_range;
CREATE FUNCTION public.analytics_caller_leads(p_caller uuid,p_stage text,p_start timestamptz DEFAULT NULL,p_end timestamptz DEFAULT NULL,p_limit integer DEFAULT 50)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public AS $$ SELECT public.analytics_caller_leads_range(p_caller,p_stage,p_start,p_end,p_limit); $$;
REVOKE ALL ON FUNCTION public.analytics_caller_leads(uuid,text,timestamptz,timestamptz,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.analytics_caller_leads(uuid,text,timestamptz,timestamptz,integer) TO authenticated,service_role;