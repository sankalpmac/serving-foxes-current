CREATE TABLE public.lead_events (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads(id) on delete cascade,
  actor_id uuid references public.profiles(id),
  actor_name text,
  type text not null,
  detail text,
  created_at timestamptz not null default now()
);

GRANT SELECT, INSERT ON public.lead_events TO authenticated;
GRANT ALL ON public.lead_events TO service_role;

ALTER TABLE public.lead_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "approved members read lead timeline"
ON public.lead_events
FOR SELECT
TO authenticated
USING (
  is_approved(auth.uid())
  AND (
    has_role(auth.uid(), 'admin'::app_role)
    OR EXISTS (
      SELECT 1 FROM public.leads l
      WHERE l.id = lead_id AND l.assigned_to = auth.uid()
    )
  )
);

CREATE POLICY "approved members record lead events"
ON public.lead_events
FOR INSERT
TO authenticated
WITH CHECK (is_approved(auth.uid()) AND actor_id = auth.uid());

CREATE INDEX lead_events_lead_created_idx ON public.lead_events (lead_id, created_at DESC);