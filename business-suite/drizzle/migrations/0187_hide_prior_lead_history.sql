ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS history_hidden_before timestamptz;

CREATE TABLE IF NOT EXISTS public.lead_hidden_notes (
  lead_id uuid PRIMARY KEY REFERENCES public.leads(id) ON DELETE CASCADE,
  notes text, follow_up_note text, caller_note text,
  hidden_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.lead_hidden_notes TO authenticated;
GRANT ALL ON public.lead_hidden_notes TO service_role;
ALTER TABLE public.lead_hidden_notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admins read hidden notes" ON public.lead_hidden_notes FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role));

CREATE OR REPLACE FUNCTION public.lead_history_visible(_lead uuid, _at timestamptz)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((SELECT l.history_hidden_before IS NULL OR _at >= l.history_hidden_before FROM leads l WHERE l.id = _lead), true)
$$;
REVOKE EXECUTE ON FUNCTION public.lead_history_visible(uuid, timestamptz) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.lead_history_visible(uuid, timestamptz) TO authenticated, service_role;

CREATE POLICY "hidden_prior_history_calls" ON public.call_logs AS RESTRICTIVE FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role) OR public.lead_history_visible(lead_id, created_at));
CREATE POLICY "hidden_prior_history_events" ON public.lead_events AS RESTRICTIVE FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role) OR public.lead_history_visible(lead_id, created_at));