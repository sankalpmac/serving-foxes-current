CREATE TABLE public.warm_flow_concern_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  company_number text,
  choice_button_id text,
  choice_label text NOT NULL,
  resulting_process public.follow_up_process NOT NULL,
  whatsapp_message_id text NOT NULL UNIQUE,
  received_at timestamptz NOT NULL DEFAULT now(),
  source text NOT NULL CHECK (source IN ('button','typed'))
);
GRANT SELECT ON public.warm_flow_concern_answers TO authenticated;
GRANT ALL ON public.warm_flow_concern_answers TO service_role;
ALTER TABLE public.warm_flow_concern_answers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins and lead owner read concern answers" ON public.warm_flow_concern_answers FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR EXISTS (SELECT 1 FROM public.leads l WHERE l.id=lead_id AND l.assigned_to=auth.uid()));
CREATE INDEX warm_flow_concern_answers_lead ON public.warm_flow_concern_answers(lead_id);

ALTER TABLE public.inbound_items
  ADD COLUMN IF NOT EXISTS company_number text,
  ADD COLUMN IF NOT EXISTS director_name text,
  ADD COLUMN IF NOT EXISTS concern_label text,
  ADD COLUMN IF NOT EXISTS confirmed_at timestamptz;
ALTER TABLE public.new_companies ADD COLUMN IF NOT EXISTS converted_inbound_at timestamptz;
UPDATE public.new_companies n SET converted_inbound_at=now() FROM public.leads l WHERE l.id=n.lead_id AND l.follow_up_direction='inbound' AND n.converted_inbound_at IS NULL;

CREATE FUNCTION public.warm_flow_direction_sync() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NEW.follow_up_direction IS DISTINCT FROM OLD.follow_up_direction THEN
    UPDATE public.new_companies SET converted_inbound_at=CASE WHEN NEW.follow_up_direction='inbound' THEN coalesce(converted_inbound_at,now()) ELSE NULL END WHERE lead_id=NEW.id;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER warm_flow_direction_sync AFTER UPDATE OF follow_up_direction ON public.leads FOR EACH ROW EXECUTE FUNCTION public.warm_flow_direction_sync();

CREATE FUNCTION public.record_warm_flow_concern(p_lead uuid,p_message_id text,p_button_id text,p_label text,p_process public.follow_up_process,p_source text,p_text text,p_note text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE cn text; ins uuid;
BEGIN
  IF auth.role()<>'service_role' THEN RAISE EXCEPTION 'Service required'; END IF;
  SELECT company_number INTO cn FROM public.new_companies WHERE lead_id=p_lead LIMIT 1;
  INSERT INTO public.warm_flow_concern_answers(lead_id,company_number,choice_button_id,choice_label,resulting_process,whatsapp_message_id,source)
    VALUES(p_lead,cn,p_button_id,p_label,p_process,p_message_id,p_source)
    ON CONFLICT (whatsapp_message_id) DO NOTHING RETURNING id INTO ins;
  IF ins IS NULL THEN RETURN false; END IF;
  UPDATE public.leads SET process=p_process,follow_up_direction='inbound',lead_source='warm_flow_confirmed',caller_note=coalesce(p_note,caller_note) WHERE id=p_lead;
  UPDATE public.inbound_items SET process=p_process,concern_label=p_label,intent='concern:'||p_process::text,company_number=coalesce(company_number,cn) WHERE lead_id=p_lead AND source='warm_flow_whatsapp';
  INSERT INTO public.lead_events(lead_id,type,detail,actor_name) VALUES(p_lead,'director_confirm','Concern answer: '||p_label||' → '||p_process::text||' ('||p_source||') “'||left(coalesce(p_text,''),300)||'”','Warm Flow WhatsApp');
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.record_warm_flow_concern(uuid,text,text,text,public.follow_up_process,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_warm_flow_concern(uuid,text,text,text,public.follow_up_process,text,text,text) TO service_role;

ALTER PUBLICATION supabase_realtime ADD TABLE public.inbound_items;