-- Senior consultants get the admin's Marketing, Analytics, Attendance and Admin-panel powers,
-- but never Hiring and never any change to an admin account.
CREATE OR REPLACE FUNCTION public.is_manager(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role IN ('admin'::public.app_role, 'senior_consultant'::public.app_role)
  )
$$;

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
  IF p_role NOT IN ('member'::public.app_role, 'senior_consultant'::public.app_role) THEN
    RAISE EXCEPTION 'Only Team member or Senior consultant can be assigned here';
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

REVOKE ALL ON FUNCTION public.set_member_role(uuid, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_member_role(uuid, public.app_role) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_manager(uuid) TO authenticated;

-- Re-point the admin checks inside the Marketing / Analytics / Attendance database
-- functions from "admin only" to "admin or senior consultant".
DO $do$
DECLARE
  r record;
  def text;
BEGIN
  FOR r IN
    SELECT p.oid
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.prokind = 'f'
      AND p.proname IN ('csv_delete_begin','csv_delete_preview','csv_delete_step','csv_source_analytics',
        'duplicate_group_leads','duplicate_phone_groups','existing_phones','finder_write_back',
        'guard_work_session_insert','guard_work_session_update','lead_email_health','lead_filter_options',
        'link_csv_rows','marketing_analytics','member_performance','search_leads')
  LOOP
    def := pg_get_functiondef(r.oid);
    def := regexp_replace(def,
      '(public\.)?has_role\(([^,()]+(\(\))?),\s*''admin''(::(public\.)?app_role)?\)',
      'public.is_manager(\2)', 'g');
    EXECUTE def;
  END LOOP;
END
$do$;

-- Marketing, Analytics, Attendance and Admin-panel tables: admin or senior consultant.
ALTER POLICY "profiles readable" ON public.profiles
  USING ((id = auth.uid()) OR public.is_manager(auth.uid()));
ALTER POLICY "admin updates profiles" ON public.profiles
  USING (public.is_manager(auth.uid()) AND (public.has_role(auth.uid(), 'admin') OR NOT public.has_role(id, 'admin')))
  WITH CHECK (public.is_manager(auth.uid()) AND (public.has_role(auth.uid(), 'admin') OR NOT public.has_role(id, 'admin')));
ALTER POLICY "roles readable" ON public.user_roles
  USING ((user_id = auth.uid()) OR public.is_manager(auth.uid()));
ALTER POLICY "admin manages email lists" ON public.email_lists
  USING (public.is_manager(auth.uid())) WITH CHECK (public.is_manager(auth.uid()));
ALTER POLICY "admin reads all calls" ON public.call_logs
  USING (public.is_manager(auth.uid()) OR (caller_id = auth.uid()));
ALTER POLICY "approved members read lead timeline" ON public.lead_events
  USING (public.is_approved(auth.uid()) AND (public.is_manager(auth.uid()) OR EXISTS (
    SELECT 1 FROM public.leads l WHERE l.id = lead_events.lead_id AND l.assigned_to = auth.uid())));
ALTER POLICY "admin manages leads" ON public.leads
  USING ((SELECT public.is_manager((SELECT auth.uid()))))
  WITH CHECK ((SELECT public.is_manager((SELECT auth.uid()))));
ALTER POLICY "admin manages list members" ON public.email_list_members
  USING ((SELECT public.is_manager((SELECT auth.uid()))))
  WITH CHECK ((SELECT public.is_manager((SELECT auth.uid()))));
ALTER POLICY "admin manages csv sources" ON public.csv_sources
  USING (public.is_manager(auth.uid())) WITH CHECK (public.is_manager(auth.uid()));
ALTER POLICY "admin manages csv source leads" ON public.csv_source_leads
  USING (public.is_manager(auth.uid())) WITH CHECK (public.is_manager(auth.uid()));
ALTER POLICY "Members read own sessions" ON public.work_sessions
  USING ((user_id = auth.uid()) OR public.is_manager(auth.uid()));
ALTER POLICY "Members end own open sessions" ON public.work_sessions
  USING ((user_id = auth.uid()) OR public.is_manager(auth.uid()))
  WITH CHECK ((user_id = auth.uid()) OR public.is_manager(auth.uid()));
ALTER POLICY "Admins delete sessions" ON public.work_sessions
  USING (public.is_manager(auth.uid()));
ALTER POLICY "admin manages targets" ON public.performance_targets
  USING (public.is_manager(auth.uid())) WITH CHECK (public.is_manager(auth.uid()));

-- Hiring stays admin-only (candidates, hiring settings and CV files).
ALTER POLICY "approved members manage candidates" ON public.candidates
  USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
ALTER POLICY "approved read hiring config" ON public.hiring_config
  USING (public.has_role(auth.uid(), 'admin'));
ALTER POLICY "approved read cvs" ON storage.objects
  USING ((bucket_id = 'cvs') AND public.has_role(auth.uid(), 'admin'));
ALTER POLICY "approved update cvs" ON storage.objects
  USING ((bucket_id = 'cvs') AND public.has_role(auth.uid(), 'admin'));
ALTER POLICY "approved upload cvs" ON storage.objects
  WITH CHECK ((bucket_id = 'cvs') AND public.has_role(auth.uid(), 'admin'));