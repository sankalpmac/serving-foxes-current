CREATE TRIGGER lemlist_sent_followup_attempt AFTER INSERT ON public.lemlist_sent FOR EACH ROW EXECUTE FUNCTION public.count_followup_attempt();
CREATE OR REPLACE FUNCTION public.stop_completed_followup_sequences() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF OLD.follow_up_at IS NOT NULL AND NEW.follow_up_at IS NULL AND (NEW.follow_up_attempts>=13 OR NEW.last_call_outcome IS DISTINCT FROM OLD.last_call_outcome) THEN
  UPDATE public.funding_sequence_runs SET state='stopped',last_error='Follow-up cycle finished',updated_at=now() WHERE lead_id=NEW.id AND state NOT IN ('completed','stopped');
  UPDATE public.whatsapp_sequence_runs SET state='stopped',last_error='Follow-up cycle finished',updated_at=now() WHERE lead_id=NEW.id AND state NOT IN ('completed','stopped');
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER leads_stop_completed_followup_sequences AFTER UPDATE ON public.leads FOR EACH ROW EXECUTE FUNCTION public.stop_completed_followup_sequences();
REVOKE ALL ON FUNCTION public.stop_completed_followup_sequences() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.stop_completed_followup_sequences() TO service_role;