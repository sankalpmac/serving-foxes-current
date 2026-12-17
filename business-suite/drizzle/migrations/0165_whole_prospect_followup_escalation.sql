CREATE OR REPLACE FUNCTION public.sync_prospect_follow_up_owner()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO public
AS $$
BEGIN
  IF NEW.assigned_to IS NULL OR NEW.assigned_to IS NOT DISTINCT FROM OLD.assigned_to THEN
    RETURN NEW;
  END IF;
  UPDATE public.follow_up_enrolments
    SET agent_id = NEW.assigned_to
    WHERE lead_id = NEW.id AND state NOT IN ('completed', 'stopped', 'cancelled');
  UPDATE public.sms_sequence_runs
    SET agent_id = NEW.assigned_to
    WHERE lead_id = NEW.id AND state NOT IN ('completed', 'stopped', 'cancelled');
  UPDATE public.whatsapp_sequence_runs
    SET agent_id = NEW.assigned_to
    WHERE lead_id = NEW.id AND state NOT IN ('completed', 'stopped', 'cancelled');
  UPDATE public.funding_sequence_runs
    SET agent_id = NEW.assigned_to
    WHERE lead_id = NEW.id AND state NOT IN ('completed', 'stopped', 'cancelled');
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.sync_prospect_follow_up_owner() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_prospect_follow_up_owner() TO service_role;
CREATE TRIGGER leads_sync_prospect_follow_up_owner
AFTER UPDATE OF assigned_to ON public.leads
FOR EACH ROW EXECUTE FUNCTION public.sync_prospect_follow_up_owner();
COMMENT ON FUNCTION public.sync_prospect_follow_up_owner() IS 'Transfers ongoing follow-up ownership with the canonical prospect assignment; preserves schedules, consent and immutable message/call history, and never sends or restarts automation.';