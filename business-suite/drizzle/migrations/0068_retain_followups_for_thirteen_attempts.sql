ALTER TABLE public.leads ADD COLUMN follow_up_attempts integer NOT NULL DEFAULT 0 CHECK (follow_up_attempts BETWEEN 0 AND 13);
ALTER TABLE public.leads ADD COLUMN follow_up_cycle_started_at timestamptz;
UPDATE public.leads SET follow_up_cycle_started_at=coalesce(last_called_at,created_at) WHERE follow_up_at IS NOT NULL;
CREATE OR REPLACE FUNCTION public.retain_followup_cycle() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF OLD.follow_up_at IS NOT NULL THEN
  IF NEW.last_call_outcome IS DISTINCT FROM OLD.last_call_outcome OR NEW.follow_up_attempts>=13 THEN
   NEW.follow_up_at:=NULL; NEW.follow_up_note:=NULL;
  ELSIF NEW.follow_up_at IS NULL THEN
   NEW.follow_up_at:=OLD.follow_up_at; NEW.follow_up_note:=OLD.follow_up_note;
  END IF;
 ELSIF NEW.follow_up_at IS NOT NULL THEN
  IF OLD.follow_up_attempts>=13 AND NEW.last_call_outcome IS NOT DISTINCT FROM OLD.last_call_outcome THEN
   NEW.follow_up_at:=NULL; NEW.follow_up_note:=NULL;
  ELSE
   NEW.follow_up_attempts:=0; NEW.follow_up_cycle_started_at:=now();
  END IF;
 END IF;
 IF auth.role()='authenticated' THEN
  NEW.follow_up_attempts:=OLD.follow_up_attempts;
  IF OLD.follow_up_at IS NOT NULL THEN NEW.follow_up_cycle_started_at:=OLD.follow_up_cycle_started_at; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER leads_retain_followup_cycle BEFORE UPDATE ON public.leads FOR EACH ROW EXECUTE FUNCTION public.retain_followup_cycle();
CREATE OR REPLACE FUNCTION public.count_followup_attempt() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF TG_TABLE_NAME='whatsapp_messages' THEN
  IF NEW.direction<>'outbound' OR NEW.provider_id IS NULL OR NEW.state NOT IN ('accepted','sent','delivered','read') THEN RETURN NEW; END IF;
 END IF;
 UPDATE public.leads SET follow_up_attempts=least(follow_up_attempts+1,13) WHERE id=NEW.lead_id AND follow_up_at IS NOT NULL;
 RETURN NEW;
END $$;
CREATE TRIGGER call_logs_followup_attempt AFTER INSERT ON public.call_logs FOR EACH ROW EXECUTE FUNCTION public.count_followup_attempt();
CREATE TRIGGER lead_emails_followup_attempt AFTER INSERT ON public.lead_emails FOR EACH ROW EXECUTE FUNCTION public.count_followup_attempt();
CREATE TRIGGER whatsapp_followup_attempt AFTER INSERT ON public.whatsapp_messages FOR EACH ROW EXECUTE FUNCTION public.count_followup_attempt();
REVOKE ALL ON FUNCTION public.retain_followup_cycle() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.count_followup_attempt() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.retain_followup_cycle(), public.count_followup_attempt() TO service_role;