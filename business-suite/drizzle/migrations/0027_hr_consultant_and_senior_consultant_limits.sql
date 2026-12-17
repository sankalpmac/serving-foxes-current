-- HR / Quality consultant: Hiring + Data Analytics (read-only view of marketing data).
-- Senior consultant: no Hiring, no Admin panel, cannot add leads.
CREATE OR REPLACE FUNCTION public.can_view_analytics(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id
      AND role IN ('admin'::public.app_role, 'senior_consultant'::public.app_role, 'hr_consultant'::public.app_role)
  )
$$;

CREATE OR REPLACE FUNCTION public.can_manage_hiring(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id
      AND role IN ('admin'::public.app_role, 'hr_consultant'::public.app_role)
  )
$$;

GRANT EXECUTE ON FUNCTION public.can_view_analytics(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_manage_hiring(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_member_role(p_user uuid, p_role public.app_role)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Only an admin can change roles';
  END IF;
  IF p_user = auth.uid() THEN
    RAISE EXCEPTION 'You cannot change your own role';
  END IF;
  IF p_role NOT IN ('member'::public.app_role, 'senior_consultant'::public.app_role, 'hr_consultant'::public.app_role) THEN
    RAISE EXCEPTION 'Only Team member, Senior consultant or HR / Quality consultant can be assigned here';
  END IF;
  IF public.has_role(p_user, 'admin') THEN
    RAISE EXCEPTION 'Admin accounts cannot be changed here';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_user) THEN
    RAISE EXCEPTION 'Member not found';
  END IF;
  DELETE FROM public.user_roles WHERE user_id = p_user AND role <> p_role;
  INSERT INTO public.user_roles (user_id, role)
  SELECT p_user, p_role
  WHERE NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = p_user AND role = p_role);
END;
$$;

-- Analytics functions open to HR / Quality consultants too.
DO $do$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT p.oid
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.prokind = 'f'
      AND p.proname IN ('marketing_analytics', 'csv_source_analytics')
  LOOP
    EXECUTE replace(pg_get_functiondef(r.oid), 'public.is_manager(auth.uid())', 'public.can_view_analytics(auth.uid())');
  END LOOP;
END
$do$;

-- Leads: only an admin adds leads; senior consultants read, update and delete.
ALTER POLICY "admin manages leads" ON public.leads
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)))
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
CREATE POLICY "managers update leads" ON public.leads FOR UPDATE TO authenticated
  USING ((SELECT public.is_manager((SELECT auth.uid()))))
  WITH CHECK ((SELECT public.is_manager((SELECT auth.uid()))));
CREATE POLICY "managers delete leads" ON public.leads FOR DELETE TO authenticated
  USING ((SELECT public.is_manager((SELECT auth.uid()))));
CREATE POLICY "analytics viewers read leads" ON public.leads FOR SELECT TO authenticated
  USING ((SELECT public.can_view_analytics((SELECT auth.uid()))));

-- Admin panel is admin-only: approvals, agent IDs and targets.
ALTER POLICY "admin updates profiles" ON public.profiles
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));
ALTER POLICY "profiles readable" ON public.profiles
  USING ((id = auth.uid()) OR public.can_view_analytics(auth.uid()));
ALTER POLICY "admin manages targets" ON public.performance_targets
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "analytics viewers read targets" ON public.performance_targets FOR SELECT TO authenticated
  USING (public.can_view_analytics(auth.uid()));

-- Read-only marketing data for analytics viewers (needed for Data Analytics and its backup).
ALTER POLICY "admin reads all calls" ON public.call_logs
  USING (public.can_view_analytics(auth.uid()) OR (caller_id = auth.uid()));
ALTER POLICY "approved members read lead timeline" ON public.lead_events
  USING (public.is_approved(auth.uid()) AND (public.can_view_analytics(auth.uid()) OR EXISTS (
    SELECT 1 FROM public.leads l WHERE l.id = lead_events.lead_id AND l.assigned_to = auth.uid())));
CREATE POLICY "analytics viewers read csv sources" ON public.csv_sources FOR SELECT TO authenticated
  USING (public.can_view_analytics(auth.uid()));
CREATE POLICY "analytics viewers read csv source leads" ON public.csv_source_leads FOR SELECT TO authenticated
  USING (public.can_view_analytics(auth.uid()));
CREATE POLICY "analytics viewers read email lists" ON public.email_lists FOR SELECT TO authenticated
  USING (public.can_view_analytics(auth.uid()));
CREATE POLICY "analytics viewers read list members" ON public.email_list_members FOR SELECT TO authenticated
  USING (public.can_view_analytics(auth.uid()));
CREATE POLICY "analytics viewers read sessions" ON public.work_sessions FOR SELECT TO authenticated
  USING (public.can_view_analytics(auth.uid()));

-- Hiring: admin or HR / Quality consultant.
ALTER POLICY "approved members manage candidates" ON public.candidates
  USING (public.can_manage_hiring(auth.uid())) WITH CHECK (public.can_manage_hiring(auth.uid()));
ALTER POLICY "admin writes hiring config" ON public.hiring_config
  USING (public.can_manage_hiring(auth.uid())) WITH CHECK (public.can_manage_hiring(auth.uid()));
ALTER POLICY "approved read hiring config" ON public.hiring_config
  USING (public.can_manage_hiring(auth.uid()));
ALTER POLICY "admin delete cvs" ON storage.objects
  USING ((bucket_id = 'cvs') AND public.can_manage_hiring(auth.uid()));
ALTER POLICY "approved read cvs" ON storage.objects
  USING ((bucket_id = 'cvs') AND public.can_manage_hiring(auth.uid()));
ALTER POLICY "approved update cvs" ON storage.objects
  USING ((bucket_id = 'cvs') AND public.can_manage_hiring(auth.uid()));
ALTER POLICY "approved upload cvs" ON storage.objects
  WITH CHECK ((bucket_id = 'cvs') AND public.can_manage_hiring(auth.uid()));