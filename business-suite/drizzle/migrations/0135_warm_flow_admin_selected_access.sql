CREATE TABLE public.warm_flow_access (user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE, granted_by uuid NOT NULL DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.warm_flow_access TO authenticated;
GRANT ALL ON public.warm_flow_access TO service_role;
ALTER TABLE public.warm_flow_access ENABLE ROW LEVEL SECURITY;
CREATE POLICY warm_flow_access_read ON public.warm_flow_access FOR SELECT TO authenticated USING (public.is_approved(auth.uid()) AND (user_id=auth.uid() OR public.has_role(auth.uid(),'admin')));
CREATE POLICY warm_flow_access_admin_write ON public.warm_flow_access FOR ALL TO authenticated USING (public.is_approved(auth.uid()) AND public.has_role(auth.uid(),'admin')) WITH CHECK (public.is_approved(auth.uid()) AND public.has_role(auth.uid(),'admin') AND granted_by=auth.uid());
CREATE FUNCTION public.can_view_warm_flow() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT coalesce(public.is_approved(auth.uid()),false) AND (public.has_role(auth.uid(),'admin') OR EXISTS (SELECT 1 FROM public.warm_flow_access WHERE user_id=auth.uid())); $$;
REVOKE ALL ON FUNCTION public.can_view_warm_flow() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_view_warm_flow() TO authenticated, service_role;
CREATE POLICY warm_flow_selected_viewers ON public.new_companies AS RESTRICTIVE FOR SELECT TO authenticated USING (public.can_view_warm_flow() AND (public.has_role(auth.uid(),'admin') OR (nullif(btrim(phone),'') IS NOT NULL AND converted_inbound_at IS NULL)));
CREATE POLICY warm_flow_feed_admin_read ON public.ch_feed_settings AS RESTRICTIVE FOR SELECT TO authenticated USING (public.is_approved(auth.uid()) AND public.has_role(auth.uid(),'admin'));
CREATE OR REPLACE FUNCTION public.ch_feed_summary() RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path=public AS $$ BEGIN
 IF NOT coalesce(public.is_approved(auth.uid()),false) OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Only Admin can view company discovery totals'; END IF;
 RETURN (SELECT jsonb_build_object('total',count(*),'qualified',count(*) FILTER(WHERE qualified),'with_website',count(*) FILTER(WHERE website IS NOT NULL),'added_today',count(*) FILTER(WHERE pushed_to_leads_at>=date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'),'usage_today',count(*) FILTER(WHERE enrichment_checked_at>=date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'),'last_stream_update',(SELECT updated_at FROM ch_stream_state WHERE id=1)) FROM new_companies);
END $$;
CREATE OR REPLACE FUNCTION public.claim_company_lead(p_lead uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 IF NOT public.can_view_warm_flow() THEN RAISE EXCEPTION 'Warm Flow access required'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.new_companies WHERE lead_id=p_lead) THEN RAISE EXCEPTION 'Company prospect not found'; END IF;
 UPDATE public.leads SET assigned_to=auth.uid() WHERE id=p_lead AND assigned_to IS NULL;
 IF NOT EXISTS(SELECT 1 FROM public.leads WHERE id=p_lead AND assigned_to=auth.uid()) AND NOT public.is_manager(auth.uid()) THEN RAISE EXCEPTION 'This prospect is already with another member'; END IF;
 RETURN p_lead;
END $$;