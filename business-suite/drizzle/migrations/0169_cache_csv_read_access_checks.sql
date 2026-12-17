ALTER POLICY "contact_stop_visibility" ON public.leads USING ((SELECT public.has_role(auth.uid(), 'admin'::public.app_role)) OR public.lead_contact_open(id));
ALTER POLICY "contact_stop_csv_visibility" ON public.csv_source_leads USING ((SELECT public.has_role(auth.uid(), 'admin'::public.app_role)) OR public.lead_contact_open(lead_id));
ALTER POLICY "admin manages csv source leads" ON public.csv_source_leads USING ((SELECT public.is_manager(auth.uid())));
ALTER POLICY "analytics viewers read csv source leads" ON public.csv_source_leads USING ((SELECT public.can_view_analytics(auth.uid())));
ALTER POLICY "admin manages csv sources" ON public.csv_sources USING ((SELECT public.is_manager(auth.uid())));
ALTER POLICY "analytics viewers read csv sources" ON public.csv_sources USING ((SELECT public.can_view_analytics(auth.uid())));