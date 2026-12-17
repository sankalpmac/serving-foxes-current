ALTER TABLE public.support_contacts ADD COLUMN email_assigned_to uuid REFERENCES public.profiles(id) ON DELETE SET NULL;
COMMENT ON COLUMN public.support_contacts.email_assigned_to IS 'Admin-assigned support email sender; null blocks all support email sends. Independent of Suite lead ownership.';
CREATE INDEX support_contacts_email_assignee ON public.support_contacts(email_assigned_to) WHERE email_assigned_to IS NOT NULL;
CREATE FUNCTION public.support_assign_email(p_contact uuid,p_user uuid DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE previous_user uuid;
BEGIN
 PERFORM public.support_require();
 IF p_user IS NOT NULL AND NOT (public.has_role(p_user,'admin') OR public.has_role(p_user,'super_admin')) THEN RAISE EXCEPTION 'The assigned user must have Customer Support access' USING ERRCODE='42501'; END IF;
 SELECT email_assigned_to INTO previous_user FROM public.support_contacts WHERE id=p_contact FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Contact not found'; END IF;
 UPDATE public.support_contacts SET email_assigned_to=p_user WHERE id=p_contact;
 INSERT INTO public.support_audit(actor_id,action,contact_id,detail) VALUES(auth.uid(),'email_assignment',p_contact,jsonb_build_object('previous_user',previous_user,'assigned_user',p_user));
END $$;
REVOKE ALL ON FUNCTION public.support_assign_email(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.support_assign_email(uuid,uuid) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.support_reserve_send(p_actor uuid,p_contact uuid,p_channel text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE rid uuid; assigned_user uuid;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' OR NOT (public.has_role(p_actor,'admin') OR public.has_role(p_actor,'super_admin')) THEN RAISE EXCEPTION 'Support access denied' USING ERRCODE='42501'; END IF;
 IF p_channel IS NULL OR p_channel NOT IN('whatsapp','email') THEN RAISE EXCEPTION 'Invalid channel'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_actor::text,732));
 IF NOT public.support_contact_open(p_contact) THEN RAISE EXCEPTION 'This contact opted out or is marked do-not-contact. Nothing sent'; END IF;
 IF p_channel='email' THEN
  SELECT email_assigned_to INTO assigned_user FROM public.support_contacts WHERE id=p_contact FOR UPDATE;
  IF assigned_user IS DISTINCT FROM p_actor THEN RAISE EXCEPTION 'Admin must assign this contact to you before you can send a Customer Support email' USING ERRCODE='42501'; END IF;
 END IF;
 IF (SELECT count(*) FROM public.support_send_log WHERE actor_id=p_actor AND created_at>clock_timestamp()-interval '1 minute')>=30 THEN RAISE EXCEPTION 'Support rate limit: maximum 30 sends per user per rolling minute. Please wait before sending again'; END IF;
 INSERT INTO public.support_send_log(actor_id,contact_id,channel) VALUES(p_actor,p_contact,p_channel) RETURNING id INTO rid;RETURN rid;
END $$;
REVOKE ALL ON FUNCTION public.support_reserve_send(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.support_reserve_send(uuid,uuid,text) TO service_role;