CREATE OR REPLACE FUNCTION public.save_lead_contacts(p_lead uuid, p_name text, p_phone text, p_email text, p_contacts jsonb)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $function$
DECLARE target public.leads; who text;
BEGIN
  IF NOT coalesce(public.is_approved(auth.uid()), false)
    OR NOT coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false) THEN
    RAISE EXCEPTION 'Only Admin can edit lead contact details.';
  END IF;

  SELECT * INTO target FROM public.leads WHERE id = p_lead FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lead not found.';
  END IF;
  IF nullif(trim(p_name), '') IS NULL OR length(p_name) > 200 THEN
    RAISE EXCEPTION 'Enter a valid name.';
  END IF;
  IF p_contacts IS NULL OR jsonb_typeof(p_contacts) <> 'array' OR jsonb_array_length(p_contacts) > 50 THEN
    RAISE EXCEPTION 'Invalid additional contacts.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_contacts) c
    WHERE jsonb_typeof(c) <> 'object'
      OR length(coalesce(c->>'name', '')) > 200
      OR length(coalesce(c->>'phone', '')) > 100
      OR length(coalesce(c->>'email', '')) > 320
      OR (nullif(trim(c->>'name'), '') IS NULL AND nullif(trim(c->>'phone'), '') IS NULL AND nullif(trim(c->>'email'), '') IS NULL)
  ) THEN
    RAISE EXCEPTION 'Enter a name, phone or email for each contact.';
  END IF;
  IF length(coalesce(p_phone, '')) > 100 OR length(coalesce(p_email, '')) > 320 THEN
    RAISE EXCEPTION 'Contact detail is too long.';
  END IF;

  UPDATE public.leads
  SET full_name = trim(p_name),
      phone = nullif(trim(p_phone), ''),
      email = nullif(trim(p_email), ''),
      additional_contacts = p_contacts
  WHERE id = p_lead;

  SELECT full_name INTO who FROM public.profiles WHERE id = auth.uid();
  INSERT INTO public.lead_events(lead_id, actor_id, actor_name, type, detail)
  VALUES (p_lead, auth.uid(), who, 'contacts_updated', 'Updated primary and additional contact details');
END
$function$;

CREATE OR REPLACE FUNCTION public.guard_lead_contact_details()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $function$
BEGIN
  IF auth.uid() IS NOT NULL
    AND NOT coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false)
    AND (
      NEW.phone IS DISTINCT FROM OLD.phone
      OR NEW.email IS DISTINCT FROM OLD.email
      OR NEW.additional_contacts IS DISTINCT FROM OLD.additional_contacts
      OR NEW.extra_emails IS DISTINCT FROM OLD.extra_emails
    ) THEN
    RAISE EXCEPTION 'Only Admin can change lead phone numbers or emails.';
  END IF;
  RETURN NEW;
END
$function$;

CREATE TRIGGER leads_admin_only_contact_details
BEFORE UPDATE OF phone, email, additional_contacts, extra_emails ON public.leads
FOR EACH ROW EXECUTE FUNCTION public.guard_lead_contact_details();