CREATE TABLE public.prospect_channel_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('call_script','email','whatsapp','sms')),
  result text NOT NULL,
  source text NOT NULL DEFAULT 'member' CHECK (source IN ('ai','member')),
  source_message_id text,
  reason text,
  decided_by uuid,
  decided_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX prospect_channel_results_source_uidx ON public.prospect_channel_results (channel, source_message_id) WHERE source_message_id IS NOT NULL;
CREATE INDEX prospect_channel_results_lead_idx ON public.prospect_channel_results (lead_id, channel, decided_at DESC);
GRANT SELECT, INSERT ON public.prospect_channel_results TO authenticated;
GRANT ALL ON public.prospect_channel_results TO service_role;
ALTER TABLE public.prospect_channel_results ENABLE ROW LEVEL SECURITY;
CREATE POLICY "View results on visible prospects" ON public.prospect_channel_results FOR SELECT TO authenticated USING (public.can_email_lead(lead_id));
CREATE POLICY "Members record results on their prospects" ON public.prospect_channel_results FOR INSERT TO authenticated WITH CHECK (source = 'member' AND decided_by = (select auth.uid()) AND public.can_email_lead(lead_id));