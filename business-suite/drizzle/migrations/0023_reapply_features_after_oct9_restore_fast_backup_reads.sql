DROP POLICY IF EXISTS "approved members read lead timeline" ON public.lead_events;
CREATE POLICY "approved members read lead timeline" ON public.lead_events FOR SELECT TO authenticated
USING ((SELECT public.is_approved((SELECT auth.uid()))) AND ((SELECT public.has_role((SELECT auth.uid()), 'admin'::app_role)) OR EXISTS (SELECT 1 FROM public.leads l WHERE l.id = lead_events.lead_id AND l.assigned_to = (SELECT auth.uid()))));

DROP POLICY IF EXISTS "admin manages csv source leads" ON public.csv_source_leads;
CREATE POLICY "admin manages csv source leads" ON public.csv_source_leads FOR ALL TO authenticated
USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::app_role)))
WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin'::app_role)));

CREATE INDEX IF NOT EXISTS csv_source_leads_lead_source_idx ON public.csv_source_leads (lead_id, source_id);