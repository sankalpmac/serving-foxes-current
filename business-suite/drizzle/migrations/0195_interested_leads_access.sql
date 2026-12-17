CREATE TABLE public.interested_leads_access (user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE, granted_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.interested_leads_access ENABLE ROW LEVEL SECURITY;
CREATE POLICY interested_access_read ON public.interested_leads_access FOR SELECT TO authenticated USING (user_id=(select auth.uid()) OR (select public.has_role((select auth.uid()),'admin')));
CREATE POLICY interested_access_insert ON public.interested_leads_access FOR INSERT TO authenticated WITH CHECK ((select public.is_approved((select auth.uid()))) AND (select public.has_role((select auth.uid()),'admin')) AND granted_by=(select auth.uid()));
CREATE POLICY interested_access_update ON public.interested_leads_access FOR UPDATE TO authenticated USING ((select public.has_role((select auth.uid()),'admin'))) WITH CHECK ((select public.has_role((select auth.uid()),'admin')) AND granted_by=(select auth.uid()));
CREATE POLICY interested_access_delete ON public.interested_leads_access FOR DELETE TO authenticated USING ((select public.has_role((select auth.uid()),'admin')));
CREATE FUNCTION public.can_view_interested_leads() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT coalesce(public.is_approved(auth.uid()),false) AND (public.has_role(auth.uid(),'admin') OR EXISTS (SELECT 1 FROM public.interested_leads_access WHERE user_id=auth.uid())); $$;
REVOKE ALL ON FUNCTION public.can_view_interested_leads() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_view_interested_leads() TO authenticated, service_role;
CREATE FUNCTION public.interested_leads_list() RETURNS TABLE(id uuid, full_name text, company text, phone text, email text, last_call_outcome text, last_called_at timestamptz, follow_up_at timestamptz, follow_up_note text, assigned_name text) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$ BEGIN
 IF NOT public.can_view_interested_leads() THEN RAISE EXCEPTION 'Interested leads access required'; END IF;
 RETURN QUERY SELECT l.id, l.full_name, l.company, l.phone, l.email, l.last_call_outcome, l.last_called_at, l.follow_up_at, l.follow_up_note, coalesce(p.full_name,p.email)::text
 FROM public.leads l LEFT JOIN public.profiles p ON p.id=l.assigned_to
 WHERE lower(coalesce(l.last_call_outcome,'')) IN ('interested','awaiting documents','awaiting_documents','awaiting approval','awaiting_approval','approved')
 ORDER BY l.follow_up_at NULLS LAST, l.id;
END $$;
REVOKE ALL ON FUNCTION public.interested_leads_list() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.interested_leads_list() TO authenticated, service_role;