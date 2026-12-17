CREATE OR REPLACE FUNCTION public.warm_flow_messages_validate() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE b jsonb; BEGIN
  IF jsonb_typeof(NEW.buttons)<>'array' THEN RAISE EXCEPTION 'Buttons must be a list'; END IF;
  IF NEW.key='warm_flow_concern_question' AND jsonb_array_length(NEW.buttons)<>3 THEN RAISE EXCEPTION 'Three buttons are needed'; END IF;
  FOR b IN SELECT * FROM jsonb_array_elements(NEW.buttons) LOOP
    IF coalesce(b->>'id','')='' OR char_length(coalesce(b->>'title',''))<1 OR char_length(b->>'title')>20 THEN RAISE EXCEPTION 'Each button needs an id and a title of 20 characters or fewer'; END IF;
  END LOOP;
  IF TG_OP='UPDATE' AND (SELECT array_agg(x->>'id') FROM jsonb_array_elements(NEW.buttons) x) IS DISTINCT FROM (SELECT array_agg(x->>'id') FROM jsonb_array_elements(OLD.buttons) x) THEN RAISE EXCEPTION 'Button ids cannot change'; END IF;
  NEW.updated_at:=now(); RETURN NEW; END $$;
INSERT INTO public.warm_flow_messages(key,body,buttons) VALUES
 ('warm_flow_reply_energy','Great choice, {first_name}! Please send a copy of your latest energy bill here and we will review it for you.','[]'),
 ('warm_flow_reply_bank','Great choice, {first_name}! Let me assign an advisor to assist you.','[]'),
 ('warm_flow_reply_funding','Great choice, {first_name}! We will look at the quickest funding options for {company}. Let me assign an advisor to assist you.','[]')
ON CONFLICT (key) DO NOTHING;

ALTER TABLE public.director_confirmations
  ADD COLUMN IF NOT EXISTS reply_state text,
  ADD COLUMN IF NOT EXISTS reply_note text,
  ADD COLUMN IF NOT EXISTS reply_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS reply_provider_id text,
  ADD COLUMN IF NOT EXISTS bill_reject_state text;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS energy_bill_received_at timestamptz;

CREATE TABLE public.warm_flow_bills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  storage_path text NOT NULL UNIQUE,
  mime_type text NOT NULL CHECK (mime_type IN ('image/jpeg','image/png','application/pdf')),
  file_size integer NOT NULL CHECK (file_size > 0 AND file_size <= 10485760),
  whatsapp_message_id text NOT NULL UNIQUE,
  received_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.warm_flow_bills TO authenticated;
GRANT ALL ON public.warm_flow_bills TO service_role;
ALTER TABLE public.warm_flow_bills ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Bills follow lead visibility" ON public.warm_flow_bills FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.leads l WHERE l.id=lead_id));
CREATE INDEX warm_flow_bills_lead ON public.warm_flow_bills(lead_id);

CREATE POLICY "Lead bills readable with the lead" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id='lead-bills' AND EXISTS (SELECT 1 FROM public.warm_flow_bills b JOIN public.leads l ON l.id=b.lead_id WHERE b.storage_path=storage.objects.name));