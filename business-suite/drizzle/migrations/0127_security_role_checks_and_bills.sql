CREATE OR REPLACE FUNCTION public.can_manage_hiring(_user_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT (_user_id = auth.uid() OR auth.role() = 'service_role' OR public.has_role(auth.uid(),'admin'::public.app_role))
   AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id=_user_id AND role IN ('admin'::public.app_role,'hr_consultant'::public.app_role))
$$;
CREATE OR REPLACE FUNCTION public.can_view_team(_user_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT (_user_id = auth.uid() OR auth.role() = 'service_role' OR public.has_role(auth.uid(),'admin'::public.app_role))
   AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id=_user_id AND role IN ('admin'::public.app_role,'senior_consultant'::public.app_role,'hr_consultant'::public.app_role))
$$;
CREATE OR REPLACE FUNCTION public.lead_filter_options() RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path TO 'public' AS $$
DECLARE r jsonb; adm boolean; me uuid := auth.uid();
BEGIN
  IF me IS NULL OR NOT public.is_approved(me) THEN RAISE EXCEPTION 'forbidden'; END IF;
  adm := public.is_manager(me);
  SELECT jsonb_build_object(
    'statuses', coalesce((SELECT jsonb_agg(s ORDER BY s) FROM (SELECT status s FROM leads WHERE status <> '' AND (adm OR assigned_to=me) GROUP BY 1 ORDER BY count(*) DESC LIMIT 100) x), '[]'::jsonb),
    'sources', coalesce((SELECT jsonb_agg(s ORDER BY s) FROM (SELECT source s FROM leads WHERE source <> '' AND (adm OR assigned_to=me) GROUP BY 1 ORDER BY count(*) DESC LIMIT 200) x), '[]'::jsonb),
    'outcomes', coalesce((SELECT jsonb_agg(s ORDER BY s) FROM (SELECT last_call_outcome s FROM leads WHERE last_call_outcome <> '' AND (adm OR assigned_to=me) GROUP BY 1 ORDER BY count(*) DESC LIMIT 100) x), '[]'::jsonb),
    'total', CASE WHEN adm THEN (SELECT count(*) FROM leads) ELSE (SELECT count(*) FROM leads WHERE assigned_to = me) END,
    'unassigned', CASE WHEN adm THEN (SELECT count(*) FROM leads WHERE assigned_to IS NULL) ELSE 0 END
  ) INTO r;
  RETURN r;
END $$;
DROP POLICY IF EXISTS "Lead bills readable with the lead" ON storage.objects;
CREATE POLICY "Lead bills readable with the lead" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id='lead-bills' AND EXISTS (SELECT 1 FROM public.warm_flow_bills b JOIN public.leads l ON l.id=b.lead_id WHERE b.storage_path=storage.objects.name AND (l.assigned_to = (select auth.uid()) OR public.is_manager((select auth.uid())))));
CREATE OR REPLACE FUNCTION public.guard_lead_phone_change() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF NEW.phone IS DISTINCT FROM OLD.phone AND auth.uid() IS NOT NULL AND NOT public.is_manager(auth.uid()) THEN
    RAISE EXCEPTION 'Only a manager can change a lead''s phone number.';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_lead_phone_change ON public.leads;
CREATE TRIGGER guard_lead_phone_change BEFORE UPDATE OF phone ON public.leads FOR EACH ROW EXECUTE FUNCTION public.guard_lead_phone_change();