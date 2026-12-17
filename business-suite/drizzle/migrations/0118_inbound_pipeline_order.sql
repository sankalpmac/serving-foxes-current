ALTER TABLE public.inbound_settings ADD COLUMN IF NOT EXISTS pipeline_auto boolean NOT NULL DEFAULT false;
ALTER TABLE public.inbound_settings ADD COLUMN IF NOT EXISTS handoff_seconds integer NOT NULL DEFAULT 120;
ALTER TABLE public.inbound_settings ADD CONSTRAINT inbound_settings_handoff_range CHECK (handoff_seconds BETWEEN 10 AND 600);
COMMENT ON COLUMN public.inbound_settings.auto_first_whatsapp IS 'DEPRECATED: replaced by pipeline_auto';
COMMENT ON COLUMN public.inbound_settings.allow_default_number_fallback IS 'DEPRECATED: first inbound WhatsApp never falls back to the outbound number';
ALTER TABLE public.inbound_items ADD COLUMN IF NOT EXISTS intent text;
ALTER TABLE public.inbound_items ADD COLUMN IF NOT EXISTS customer_message text;
ALTER TABLE public.inbound_items ADD COLUMN IF NOT EXISTS whatsapp_started_at timestamptz;
ALTER TABLE public.inbound_items ADD COLUMN IF NOT EXISTS whatsapp_replied_at timestamptz;
ALTER TABLE public.inbound_items DROP CONSTRAINT inbound_items_routing_state_check;
ALTER TABLE public.inbound_items ADD CONSTRAINT inbound_items_routing_state_check CHECK (routing_state = ANY (ARRAY['process_needed','pending','waiting','assigned','called']));

CREATE TABLE IF NOT EXISTS public.inbound_intents(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  process public.follow_up_process NOT NULL,
  key text NOT NULL CHECK (key ~ '^[a-z_]{2,40}$'),
  label text NOT NULL,
  keywords text[] NOT NULL DEFAULT '{}',
  sort integer NOT NULL DEFAULT 0,
  UNIQUE(process,key)
);
ALTER TABLE public.inbound_intents ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.inbound_intents TO authenticated;
GRANT ALL ON public.inbound_intents TO service_role;
CREATE POLICY "approved read intents" ON public.inbound_intents FOR SELECT TO authenticated USING (EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=auth.uid() AND p.status='approved'));
CREATE POLICY "admin write intents" ON public.inbound_intents FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));

-- Master switch can only be turned on by the server after the readiness checklist passes.
CREATE OR REPLACE FUNCTION public.guard_inbound_pipeline_switch() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF NEW.pipeline_auto AND NOT OLD.pipeline_auto AND current_user <> 'service_role' AND coalesce(auth.role(),'') <> 'service_role' THEN
    RAISE EXCEPTION 'Use the readiness checklist to turn on the automatic inbound pipeline';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_inbound_pipeline_switch ON public.inbound_settings;
CREATE TRIGGER guard_inbound_pipeline_switch BEFORE UPDATE ON public.inbound_settings FOR EACH ROW EXECUTE FUNCTION public.guard_inbound_pipeline_switch();

-- Choosing a process for a "Process needed" item lets the pipeline continue.
CREATE OR REPLACE FUNCTION public.inbound_item_process_chosen() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF OLD.process IS NULL AND NEW.process IS NOT NULL AND NEW.routing_state='process_needed' THEN NEW.routing_state:='pending'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS inbound_item_process_chosen ON public.inbound_items;
CREATE TRIGGER inbound_item_process_chosen BEFORE UPDATE ON public.inbound_items FOR EACH ROW EXECUTE FUNCTION public.inbound_item_process_chosen();