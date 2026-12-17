CREATE OR REPLACE FUNCTION public.member_prospect_replies(_member uuid, _everyone boolean DEFAULT false)
RETURNS TABLE(id text, lead_id uuid, channel text, body text, at timestamptz, from_addr text, subject text, classification text, lead_name text, company text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _me uuid := auth.uid();
BEGIN
  IF _me IS NULL THEN RAISE EXCEPTION 'not signed in'; END IF;
  IF (_everyone OR _member IS DISTINCT FROM _me) AND NOT public.is_manager(_me) THEN
    RAISE EXCEPTION 'not allowed';
  END IF;
  RETURN QUERY
  WITH e AS (
    SELECT 'email-'||r.id::text AS id, r.lead_id, 'email'::text AS channel, coalesce(r.body, r.snippet, '') AS body, r.received_at AS at,
           r.from_email AS from_addr, r.subject, r.classification::text AS classification
    FROM lead_email_replies r JOIN leads l ON l.id = r.lead_id
    WHERE (r.classification IS NULL OR r.classification::text IN ('positive','amber'))
      AND (_everyone OR l.assigned_to = _member
           OR (SELECT le.sent_by FROM lead_emails le WHERE le.lead_id = r.lead_id AND le.sent_by IS NOT NULL ORDER BY le.sent_at ASC LIMIT 1) = _member)
    ORDER BY r.received_at DESC LIMIT 100
  ), s AS (
    SELECT 'sms-'||m.id::text, m.lead_id, 'sms'::text, coalesce(m.body,''), m.occurred_at, m.phone, NULL::text, NULL::text
    FROM sms_messages m JOIN leads l ON l.id = m.lead_id
    WHERE m.direction = 'inbound'
      AND (_everyone OR l.assigned_to = _member
           OR (SELECT o.sent_by FROM sms_messages o WHERE o.lead_id = m.lead_id AND o.direction = 'outbound' AND o.sent_by IS NOT NULL ORDER BY o.occurred_at ASC LIMIT 1) = _member)
    ORDER BY m.occurred_at DESC LIMIT 100
  ), w AS (
    SELECT 'whatsapp-'||m.id::text, m.lead_id, 'whatsapp'::text, coalesce(m.body,''), m.occurred_at, m.phone, NULL::text, NULL::text
    FROM whatsapp_messages m JOIN leads l ON l.id = m.lead_id
    WHERE m.direction = 'inbound'
      AND (_everyone OR l.assigned_to = _member
           OR (SELECT o.sent_by FROM whatsapp_messages o WHERE o.lead_id = m.lead_id AND o.direction = 'outbound' AND o.sent_by IS NOT NULL ORDER BY o.occurred_at ASC LIMIT 1) = _member)
    ORDER BY m.occurred_at DESC LIMIT 100
  ), allr AS (SELECT * FROM e UNION ALL SELECT * FROM s UNION ALL SELECT * FROM w)
  SELECT a.id, a.lead_id, a.channel, a.body, a.at, a.from_addr, a.subject, a.classification, l.full_name, l.company
  FROM allr a JOIN leads l ON l.id = a.lead_id ORDER BY a.at DESC;
END $$;
REVOKE EXECUTE ON FUNCTION public.member_prospect_replies(uuid, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.member_prospect_replies(uuid, boolean) TO authenticated, service_role;