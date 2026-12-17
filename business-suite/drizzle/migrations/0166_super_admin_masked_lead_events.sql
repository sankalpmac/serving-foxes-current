DROP POLICY IF EXISTS "approved members record lead events" ON public.lead_events;
CREATE POLICY "approved members record lead events" ON public.lead_events FOR INSERT TO authenticated
WITH CHECK (public.is_approved(auth.uid()) AND (actor_id = auth.uid() OR (actor_id IS NULL AND public.has_role(auth.uid(),'super_admin'))));