CREATE OR REPLACE FUNCTION public.can_view_analytics(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id
      AND role IN ('admin'::public.app_role, 'senior_consultant'::public.app_role)
  )
$$;

DO $$
DECLARE d text;
BEGIN
  d := pg_get_functiondef('public.marketing_analytics'::regproc);
  d := replace(d, 'IF NOT public.can_view_analytics(auth.uid()) THEN',
                  'IF NOT public.has_role(auth.uid(), ''admin''::public.app_role) THEN');
  EXECUTE d;
END $$;