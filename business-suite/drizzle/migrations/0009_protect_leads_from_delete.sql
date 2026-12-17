CREATE OR REPLACE FUNCTION public.guard_lead_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.follow_up_at IS NOT NULL AND OLD.follow_up_at > now() THEN
    RAISE EXCEPTION 'Lead "%" has a future follow-up scheduled and cannot be deleted. Clear the follow-up first.', OLD.full_name;
  END IF;
  IF OLD.last_call_outcome IN ('interested', 'callback') THEN
    RAISE EXCEPTION 'Lead "%" has call outcome "%" and cannot be deleted. Log a new outcome first.', OLD.full_name, OLD.last_call_outcome;
  END IF;
  RETURN OLD;
END;
$$;

CREATE TRIGGER leads_guard_delete
BEFORE DELETE ON public.leads
FOR EACH ROW EXECUTE FUNCTION public.guard_lead_delete();