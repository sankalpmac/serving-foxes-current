CREATE OR REPLACE FUNCTION public.guard_follow_up_date()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.follow_up_at IS NULL THEN RETURN NEW; END IF;
  IF auth.uid() IS NULL OR public.has_role(auth.uid(),'admin') THEN RETURN NEW; END IF;
  IF NEW.follow_up_at > now() + interval '24 hours'
     AND lower(coalesce(NEW.last_call_outcome,'')) NOT IN ('interested','callback','won')
     AND NOT public.lead_follow_up_engaged(NEW.id) THEN
    RAISE EXCEPTION 'Without a confirmation, a call or active talks, a follow-up can only be moved within the next 24 hours.';
  END IF;
  RETURN NEW;
END
$$;