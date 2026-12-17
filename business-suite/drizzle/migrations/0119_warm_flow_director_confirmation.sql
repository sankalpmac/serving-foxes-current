CREATE TABLE public.director_confirm_settings(
  id integer PRIMARY KEY DEFAULT 1 CHECK (id=1),
  enabled boolean NOT NULL DEFAULT false,
  template_name text NOT NULL DEFAULT 'sf_director_confirm',
  language text NOT NULL DEFAULT 'en_GB',
  start_cap integer NOT NULL DEFAULT 10 CHECK (start_cap BETWEEN 1 AND 1000),
  ramp_step integer NOT NULL DEFAULT 5 CHECK (ramp_step BETWEEN 0 AND 1000),
  max_cap integer NOT NULL DEFAULT 50 CHECK (max_cap BETWEEN 1 AND 1000),
  ramp_started_on date,
  no_reply_days integer NOT NULL DEFAULT 3 CHECK (no_reply_days BETWEEN 1 AND 30),
  error_limit integer NOT NULL DEFAULT 3 CHECK (error_limit BETWEEN 1 AND 50),
  error_streak integer NOT NULL DEFAULT 0,
  paused_reason text,
  paused_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT,UPDATE ON public.director_confirm_settings TO authenticated;
GRANT ALL ON public.director_confirm_settings TO service_role;
ALTER TABLE public.director_confirm_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin read director settings" ON public.director_confirm_settings FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY "admin update director settings" ON public.director_confirm_settings FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
INSERT INTO public.director_confirm_settings(id) VALUES (1) ON CONFLICT DO NOTHING;
-- Turning the switch on is server-only (after checks).
CREATE OR REPLACE FUNCTION public.guard_director_confirm_switch() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF NEW.enabled AND NOT OLD.enabled AND coalesce(auth.role(),'') <> 'service_role' AND current_user <> 'service_role' THEN RAISE EXCEPTION 'Turn this on from Admin → Inbound so the readiness checks run'; END IF;
  IF NEW.error_streak IS DISTINCT FROM OLD.error_streak AND coalesce(auth.role(),'') <> 'service_role' AND current_user <> 'service_role' THEN NEW.error_streak := OLD.error_streak; END IF;
  NEW.updated_at := now(); RETURN NEW;
END $$;
CREATE TRIGGER guard_director_confirm_switch BEFORE UPDATE ON public.director_confirm_settings FOR EACH ROW EXECUTE FUNCTION public.guard_director_confirm_switch();

CREATE TABLE public.director_confirmations(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  phone text NOT NULL,
  company_number text NOT NULL CHECK (company_number !~* '^MANUAL'),
  company_name text,
  state text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued','sending','sent','delivered','read','confirmed','declined','other_reply','opted_out','not_on_whatsapp','blocked','no_reply','failed','unresolved')),
  note text,
  provider_id text,
  reply_text text,
  queued_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  delivered_at timestamptz,
  read_at timestamptz,
  replied_at timestamptz,
  converted_at timestamptz,
  UNIQUE (phone, company_number)
);
CREATE INDEX director_confirmations_state_idx ON public.director_confirmations(state, queued_at);
CREATE INDEX director_confirmations_lead_idx ON public.director_confirmations(lead_id);
CREATE INDEX director_confirmations_provider_idx ON public.director_confirmations(provider_id);
GRANT SELECT ON public.director_confirmations TO authenticated;
GRANT ALL ON public.director_confirmations TO service_role;
ALTER TABLE public.director_confirmations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "read director confirmations" ON public.director_confirmations FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin') OR public.can_email_lead(lead_id));

ALTER TABLE public.inbound_items DROP CONSTRAINT inbound_items_source_check;
ALTER TABLE public.inbound_items ADD CONSTRAINT inbound_items_source_check CHECK (source = ANY (ARRAY['lemlist_reply','meta_ads','warm_flow_whatsapp']));
ALTER TABLE public.inbound_routing DROP CONSTRAINT inbound_routing_source_check;
ALTER TABLE public.inbound_routing ADD CONSTRAINT inbound_routing_source_check CHECK (source = ANY (ARRAY['lemlist_reply','meta_ads','warm_flow_whatsapp']));
ALTER TABLE public.member_processes DROP CONSTRAINT IF EXISTS member_processes_channel_focus_check;
ALTER TABLE public.member_processes ADD CONSTRAINT member_processes_channel_focus_check CHECK (channel_focus IN ('meta_ads','lemlist_reply','warm_flow_whatsapp','both'));