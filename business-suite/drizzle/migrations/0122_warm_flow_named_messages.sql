CREATE TABLE IF NOT EXISTS public.warm_flow_messages (
  key text PRIMARY KEY,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1024),
  buttons jsonb NOT NULL,
  active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, UPDATE ON public.warm_flow_messages TO authenticated;
GRANT ALL ON public.warm_flow_messages TO service_role;
ALTER TABLE public.warm_flow_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read warm flow messages" ON public.warm_flow_messages FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY "Admins edit warm flow messages" ON public.warm_flow_messages FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE FUNCTION public.warm_flow_messages_validate() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE b jsonb; BEGIN
  IF jsonb_typeof(NEW.buttons)<>'array' OR jsonb_array_length(NEW.buttons)<>3 THEN RAISE EXCEPTION 'Three buttons are needed'; END IF;
  FOR b IN SELECT * FROM jsonb_array_elements(NEW.buttons) LOOP
    IF coalesce(b->>'id','')='' OR char_length(coalesce(b->>'title',''))<1 OR char_length(b->>'title')>20 THEN RAISE EXCEPTION 'Each button needs an id and a title of 20 characters or fewer'; END IF;
  END LOOP;
  IF TG_OP='UPDATE' AND (SELECT array_agg(x->>'id') FROM jsonb_array_elements(NEW.buttons) x) IS DISTINCT FROM (SELECT array_agg(x->>'id') FROM jsonb_array_elements(OLD.buttons) x) THEN RAISE EXCEPTION 'Button ids cannot change'; END IF;
  NEW.updated_at:=now(); RETURN NEW; END $$;
CREATE TRIGGER warm_flow_messages_validate BEFORE INSERT OR UPDATE ON public.warm_flow_messages FOR EACH ROW EXECUTE FUNCTION public.warm_flow_messages_validate();
INSERT INTO public.warm_flow_messages(key,body,buttons) VALUES ('warm_flow_concern_question','Oh great! We are Serving Foxes, and we help new businesses set up everything for free. Tell us your biggest concern right now:','[{"id":"concern_energy","title":"Energy bills"},{"id":"concern_bank","title":"Bank & payments"},{"id":"concern_funding","title":"Funding"}]') ON CONFLICT (key) DO NOTHING;
CREATE TABLE IF NOT EXISTS public.director_reply_messages (message_id text PRIMARY KEY, phone text NOT NULL, received_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.director_reply_messages TO service_role;
ALTER TABLE public.director_reply_messages ENABLE ROW LEVEL SECURITY;
COMMENT ON COLUMN public.director_confirm_settings.concern_enabled IS 'DEPRECATED: the director confirmation master switch controls the concern question';
COMMENT ON COLUMN public.director_confirm_settings.concern_body IS 'DEPRECATED: replaced by warm_flow_messages.warm_flow_concern_question';
COMMENT ON COLUMN public.director_confirm_settings.concern_button_energy IS 'DEPRECATED: replaced by warm_flow_messages';
COMMENT ON COLUMN public.director_confirm_settings.concern_button_bank IS 'DEPRECATED: replaced by warm_flow_messages';
COMMENT ON COLUMN public.director_confirm_settings.concern_button_funding IS 'DEPRECATED: replaced by warm_flow_messages';