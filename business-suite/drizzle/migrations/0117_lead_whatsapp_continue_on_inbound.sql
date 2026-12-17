ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS whatsapp_continue_on_inbound boolean NOT NULL DEFAULT false;
CREATE OR REPLACE FUNCTION public.guard_whatsapp_continue_on_inbound() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NEW.whatsapp_continue_on_inbound IS DISTINCT FROM OLD.whatsapp_continue_on_inbound THEN
    IF NEW.whatsapp_continue_on_inbound AND NEW.follow_up_direction IS DISTINCT FROM 'inbound' THEN RAISE EXCEPTION 'Only inbound leads can continue on the inbound WhatsApp number'; END IF;
    IF auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Only admins can change the WhatsApp number for a lead'; END IF;
  END IF;
  IF NEW.follow_up_direction IS DISTINCT FROM 'inbound' THEN NEW.whatsapp_continue_on_inbound := false; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS guard_whatsapp_continue_on_inbound ON public.leads;
CREATE TRIGGER guard_whatsapp_continue_on_inbound BEFORE UPDATE ON public.leads FOR EACH ROW EXECUTE FUNCTION public.guard_whatsapp_continue_on_inbound();