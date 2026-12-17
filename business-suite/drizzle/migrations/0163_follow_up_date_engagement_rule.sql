CREATE OR REPLACE FUNCTION public.lead_follow_up_engaged(p_lead uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.leads l
    WHERE l.id = p_lead
      AND (
        lower(coalesce(l.last_call_outcome,'')) IN ('interested','callback','won')
        OR EXISTS (SELECT 1 FROM public.achievement_confirmations c WHERE c.lead_id = l.id)
        OR EXISTS (SELECT 1 FROM public.whatsapp_messages m WHERE m.lead_id = l.id)
        OR EXISTS (SELECT 1 FROM public.sms_messages m WHERE m.lead_id = l.id)
        OR EXISTS (SELECT 1 FROM public.lead_emails e WHERE e.lead_id = l.id)
      )
  )
$$;

GRANT EXECUTE ON FUNCTION public.lead_follow_up_engaged(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_follow_up_date()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.follow_up_at IS NULL THEN RETURN NEW; END IF;
  IF auth.uid() IS NULL OR public.has_role(auth.uid(),'admin') THEN RETURN NEW; END IF;
  IF NEW.follow_up_at > now() + interval '24 hours' AND NOT public.lead_follow_up_engaged(NEW.id) THEN
    RAISE EXCEPTION 'Without a confirmation, a call or active talks, a follow-up can only be moved within the next 24 hours.';
  END IF;
  RETURN NEW;
END
$$;

DROP TRIGGER IF EXISTS guard_follow_up_date ON public.leads;
CREATE TRIGGER guard_follow_up_date
BEFORE UPDATE OF follow_up_at ON public.leads
FOR EACH ROW
WHEN (NEW.follow_up_at IS DISTINCT FROM OLD.follow_up_at)
EXECUTE FUNCTION public.guard_follow_up_date();