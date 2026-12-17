CREATE POLICY finder_admin_only_jobs ON public.email_finder_jobs AS RESTRICTIVE FOR ALL TO authenticated USING (public.is_approved(auth.uid()) AND public.has_role(auth.uid(), 'admin'::public.app_role)) WITH CHECK (public.is_approved(auth.uid()) AND public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE POLICY finder_admin_only_rows ON public.email_finder_rows AS RESTRICTIVE FOR ALL TO authenticated USING (public.is_approved(auth.uid()) AND public.has_role(auth.uid(), 'admin'::public.app_role)) WITH CHECK (public.is_approved(auth.uid()) AND public.has_role(auth.uid(), 'admin'::public.app_role));
CREATE OR REPLACE FUNCTION public.finder_write_back(p_row uuid, p_email text, p_replace boolean DEFAULT false)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE r record; l record; nm text;
BEGIN
  IF NOT public.is_approved(auth.uid()) OR NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN RAISE EXCEPTION 'forbidden'; END IF;
  SELECT * INTO r FROM email_finder_rows WHERE id = p_row;
  IF r IS NULL OR r.lead_id IS NULL THEN RETURN 'no_lead'; END IF;
  SELECT id, email INTO l FROM leads WHERE id = r.lead_id;
  IF l IS NULL THEN RETURN 'no_lead'; END IF;
  IF p_email IS NULL THEN
    IF cardinality(r.emails) = 0 THEN
      UPDATE leads SET email_finder_status = 'not_found' WHERE id = l.id;
      RETURN 'not_found';
    END IF;
    UPDATE leads SET email_finder_status = 'found', extra_emails = r.emails WHERE id = l.id;
    RETURN 'found';
  END IF;
  p_email := lower(trim(p_email));
  IF public.is_real_email(l.email) AND NOT p_replace AND lower(l.email) <> p_email THEN
    UPDATE leads SET extra_emails = r.emails, email_finder_status = 'found' WHERE id = l.id;
    RETURN 'kept_existing';
  END IF;
  UPDATE leads SET email = p_email, extra_emails = array_remove(r.emails, p_email), email_source = 'email_finder', email_found_at = now(), email_finder_status = 'applied' WHERE id = l.id;
  UPDATE email_finder_rows SET applied_email = p_email WHERE id = p_row;
  SELECT coalesce(full_name, email) INTO nm FROM profiles WHERE id = auth.uid();
  INSERT INTO lead_events(lead_id, actor_id, actor_name, type, detail) VALUES (l.id, auth.uid(), nm, 'email_found', 'Email found by Email Finder: ' || p_email || CASE WHEN l.email IS NOT NULL AND l.email <> '' THEN ' (replaced "' || l.email || '")' ELSE '' END);
  RETURN 'applied';
END $function$;