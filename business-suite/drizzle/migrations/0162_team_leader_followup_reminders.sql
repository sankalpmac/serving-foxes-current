CREATE OR REPLACE FUNCTION public.member_follow_up_reminders(p_member uuid DEFAULT NULL::uuid, p_lead uuid DEFAULT NULL::uuid, p_bucket text DEFAULT 'due'::text, p_channel text DEFAULT 'all'::text, p_page integer DEFAULT 0)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $func$
DECLARE member_id uuid:=coalesce(p_member,auth.uid());result jsonb;
BEGIN
IF auth.uid() IS NULL OR NOT public.is_approved(auth.uid()) OR (member_id<>auth.uid() AND NOT public.has_role(auth.uid(),'admin') AND NOT public.has_role(auth.uid(),'senior_consultant')) THEN RAISE EXCEPTION 'These reminders are private to the assigned member'; END IF;
IF p_bucket IS NULL OR p_channel IS NULL OR p_page IS NULL OR p_page<0 OR p_page>10000 OR p_bucket NOT IN ('due','upcoming','all','blocked') OR p_channel NOT IN ('all','call_script','email','whatsapp','sms') THEN RAISE EXCEPTION 'Invalid reminder filter'; END IF;
WITH scoped AS MATERIALIZED (
 SELECT l.*,e.id enrolment_id,e.state enrolment_state,e.current_step,e.sequence_id,
 public.follow_up_last_call(l.id) last_call,
 (SELECT max(sent_at) FROM public.lead_emails WHERE lead_id=l.id) last_email,
 (SELECT max(occurred_at) FROM public.whatsapp_messages WHERE lead_id=l.id AND direction='outbound' AND state NOT IN ('failed','sending')) last_whatsapp,
 (SELECT max(occurred_at) FROM public.sms_messages WHERE lead_id=l.id AND direction='outbound' AND state NOT IN ('failed','sending')) last_sms,
 greatest((SELECT max(received_at) FROM public.lemlist_replies WHERE lead_id=l.id AND classification NOT IN ('negative','ignore')),(SELECT max(occurred_at) FROM public.whatsapp_messages WHERE lead_id=l.id AND direction='inbound'),(SELECT max(occurred_at) FROM public.sms_messages WHERE lead_id=l.id AND direction='inbound')) last_reply
 FROM public.leads l LEFT JOIN LATERAL(SELECT * FROM public.follow_up_enrolments WHERE lead_id=l.id ORDER BY created_at DESC LIMIT 1)e ON true
 WHERE l.assigned_to=member_id AND (p_lead IS NULL OR l.id=p_lead) AND l.contact_stopped_at IS NULL  AND public.lead_contact_open(l.id)
 AND (l.last_call_outcome='interested' OR (NOT EXISTS(SELECT 1 FROM public.whatsapp_messages r WHERE r.lead_id=l.id AND r.direction='inbound' AND public.follow_up_declined(r.body)) AND NOT EXISTS(SELECT 1 FROM public.sms_messages r WHERE r.lead_id=l.id AND r.direction='inbound' AND public.follow_up_declined(r.body))))  AND replace(lower(coalesce(l.last_call_outcome,'')),' ','_') NOT IN ('won','not_interested','wrong_number','declined','no')
), raw AS (
 SELECT l.id lead_id,'call_script'::text channel,l.follow_up_at due_at,NULL::uuid task_id,'Scheduled callback'::text title,NULL::text reason,0 priority FROM scoped l
 WHERE l.follow_up_at IS NOT NULL AND lower(coalesce(l.last_call_outcome,'')) IN ('interested','callback')
 UNION ALL
 SELECT l.id,t.channel,t.due_at,t.id,coalesce(ft.name,'Follow-up'),CASE WHEN t.reserved_at IS NOT NULL THEN 'Message in progress or awaiting review' WHEN t.status IN ('blocked','failed') THEN coalesce(t.result_note,'Needs attention') END,1
 FROM scoped l JOIN public.follow_up_tasks t ON t.enrolment_id=l.enrolment_id LEFT JOIN public.follow_up_templates ft ON ft.id=t.template_id
 WHERE l.enrolment_state='active' AND t.step=l.current_step AND t.status IN ('due','blocked','failed') AND (l.last_reply IS NULL OR l.last_reply<(SELECT started_at FROM public.follow_up_enrolments WHERE id=l.enrolment_id))
 UNION ALL
 SELECT l.id,'email',r.due_at,NULL::uuid,coalesce(et.name,'Email follow-up'),r.last_error,2 FROM scoped l JOIN public.funding_sequence_runs r ON r.lead_id=l.id LEFT JOIN public.funding_sequence_steps fs ON fs.step=r.next_step LEFT JOIN public.email_templates et ON et.id=fs.template_id
 WHERE l.enrolment_id IS NULL AND r.state IN ('pending','sending') AND r.next_step<=13 AND (l.last_reply IS NULL OR l.last_reply<r.started_at)
 UNION ALL
 SELECT l.id,'whatsapp',r.due_at,NULL::uuid,'WhatsApp follow-up',r.last_error,2 FROM scoped l JOIN public.whatsapp_sequence_runs r ON r.lead_id=l.id
 WHERE l.enrolment_id IS NULL AND r.state IN ('pending','sending') AND r.next_step<14 AND (l.last_reply IS NULL OR l.last_reply<r.started_at)
 UNION ALL
 SELECT l.id,'sms',r.due_at,NULL::uuid,'SMS follow-up',r.last_error,2 FROM scoped l JOIN public.sms_sequence_runs r ON r.lead_id=l.id
 WHERE l.enrolment_id IS NULL AND r.state IN ('pending','sending') AND r.next_step<5 AND r.consent_at IS NOT NULL AND (l.last_reply IS NULL OR l.last_reply<r.started_at)
 UNION ALL
 SELECT l.id,'email',public.follow_up_due(l.last_email,coalesce(fs.gap_days,2),'email'),NULL::uuid,et.name,NULL::text,3
 FROM scoped l JOIN LATERAL(SELECT t.* FROM public.email_templates t JOIN public.email_inboxes i ON i.kind=t.kind WHERE t.kind=(SELECT kind FROM public.lead_emails WHERE lead_id=l.id ORDER BY sent_at DESC LIMIT 1) AND coalesce(t.outreach_scope,'leads')='leads' AND (t.owner_id IS NULL OR t.owner_id=member_id) AND NOT EXISTS(SELECT 1 FROM public.lead_emails x WHERE x.lead_id=l.id AND x.template_id=t.id) ORDER BY t.sort_order,t.created_at LIMIT 1)et ON true LEFT JOIN public.funding_sequence_steps fs ON fs.template_id=et.id
 WHERE l.enrolment_id IS NULL AND l.last_email IS NOT NULL AND l.last_call IS NOT NULL AND (l.last_reply IS NULL OR l.last_reply<l.last_email) AND lower(coalesce(l.last_call_outcome,'')) IN ('interested','callback')
 UNION ALL
 SELECT l.id,c.channel,CASE WHEN c.channel='call_script' THEN public.follow_up_due(l.last_call,s.day_offset,c.channel) ELSE public.follow_up_due(coalesce(CASE c.channel WHEN 'email' THEN l.last_email WHEN 'whatsapp' THEN l.last_whatsapp WHEN 'sms' THEN l.last_sms END,l.last_call),CASE WHEN coalesce(CASE c.channel WHEN 'email' THEN l.last_email WHEN 'whatsapp' THEN l.last_whatsapp WHEN 'sms' THEN l.last_sms END,l.last_call)=l.last_call THEN s.day_offset ELSE greatest(1,s.day_offset-coalesce(previous.day_offset,0)) END,c.channel) END,NULL::uuid,coalesce(ft.name,'Follow-up'),CASE WHEN c.channel='email' AND NOT EXISTS(SELECT 1 FROM public.follow_up_process_settings WHERE process=l.process AND email_inbox<>'') THEN 'Email inbox not configured' WHEN c.channel='sms' AND NOT EXISTS(SELECT 1 FROM public.sms_sequence_runs WHERE lead_id=l.id AND consent_at IS NOT NULL AND length(consent_note)>0) THEN 'SMS consent needed' WHEN c.channel='whatsapp' AND NOT EXISTS(SELECT 1 FROM public.follow_up_whatsapp_stages WHERE product=l.process::text::public.follow_up_product AND stage=s.stage AND template_name<>'') THEN 'Approved WhatsApp template needed' END,4
 FROM scoped l JOIN public.follow_up_sequences q ON q.product=l.process::text::public.follow_up_product AND q.direction=l.follow_up_direction AND q.active JOIN public.follow_up_steps s ON s.sequence_id=q.id AND s.step=l.follow_up_attempts+1 LEFT JOIN public.follow_up_steps previous ON previous.sequence_id=q.id AND previous.step=s.step-1
 CROSS JOIN LATERAL(VALUES('call_script',s.create_call_task),('email',s.send_email),('whatsapp',s.send_whatsapp),('sms',s.send_sms))c(channel,enabled)
 LEFT JOIN LATERAL(SELECT name FROM public.follow_up_templates WHERE product=q.product AND channel=c.channel AND step_stage=s.stage AND active AND (step IS NULL OR step=s.step) ORDER BY step NULLS LAST,created_at LIMIT 1)ft ON true
 WHERE l.enrolment_id IS NULL AND c.enabled AND l.last_call IS NOT NULL AND lower(coalesce(l.last_call_outcome,'')) IN ('interested','callback') AND (l.last_reply IS NULL OR l.last_reply<l.last_call)
), member_channels AS (SELECT * FROM raw WHERE channel<>'email' AND (channel<>'call_script' OR public.lead_call_remaining(lead_id)) AND (channel<>'sms' OR (SELECT count(*) FROM public.sms_messages m JOIN public.leads sl ON sl.id=raw.lead_id WHERE m.direction='outbound' AND (m.lead_id=raw.lead_id OR public.norm_phone(m.phone)=public.norm_phone(sl.phone)))<5) UNION ALL SELECT l.id,'email',r.received_at,NULL::uuid,'Customer reply · '||CASE WHEN coalesce(r.classification,'amber')='positive' THEN 'Positive' ELSE 'Needs review' END,NULL::text,0 FROM scoped l JOIN LATERAL(SELECT * FROM public.lead_email_replies WHERE lead_id=l.id ORDER BY received_at DESC,id DESC LIMIT 1)r ON true WHERE coalesce(r.classification,'amber') IN ('positive','amber') AND r.seen_at IS NULL), retained_channels AS (SELECT * FROM member_channels UNION ALL SELECT l.id,'call_script',CASE WHEN l.follow_up_at IS NOT NULL AND isfinite(l.follow_up_at) THEN l.follow_up_at ELSE coalesce(l.last_call,l.last_called_at,l.created_at) END,NULL::uuid,'Interested prospect',CASE WHEN NOT public.lead_call_remaining(l.id) THEN 'Calling paused pending Admin approval' WHEN l.follow_up_at IS NULL OR NOT isfinite(l.follow_up_at) THEN 'Follow-up date needed' END,5 FROM scoped l WHERE l.last_call_outcome='interested'), dedup AS MATERIALIZED(SELECT DISTINCT ON (lead_id,channel) * FROM retained_channels WHERE due_at IS NOT NULL AND isfinite(due_at) ORDER BY lead_id,channel,priority,due_at), filtered AS MATERIALIZED(
 SELECT d.*,to_jsonb(l)-'call_started_count'-'call_reservation_id'-'call_approved_limit'-'follow_up_attempts'-'current_step'-'last_reply'-'last_email'-'last_whatsapp'-'last_sms'-'last_call'-'enrolment_id'-'enrolment_state'-'current_step'-'sequence_id' lead,
 CASE WHEN reason IS NOT NULL THEN 'blocked' WHEN due_at<=now() THEN 'due' ELSE 'upcoming' END bucket,
 CASE channel WHEN 'email' THEN l.last_email WHEN 'whatsapp' THEN l.last_whatsapp WHEN 'sms' THEN l.last_sms ELSE l.last_call END last_contact_at
 FROM dedup d JOIN scoped l ON l.id=d.lead_id
), selected AS(SELECT * FROM filtered WHERE (p_bucket='all' OR bucket=p_bucket) AND (p_channel='all' OR channel=p_channel)), page_rows AS(SELECT * FROM selected ORDER BY due_at,lead_id,channel LIMIT 50 OFFSET p_page*50)
SELECT jsonb_build_object('rows',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY due_at,lead_id,channel) FROM page_rows x),'[]'::jsonb),'total',(SELECT count(*) FROM selected),'counts',jsonb_build_object('due',(SELECT count(*) FROM filtered WHERE bucket='due'),'upcoming',(SELECT count(*) FROM filtered WHERE bucket='upcoming'),'blocked',(SELECT count(*) FROM filtered WHERE bucket='blocked'),'all',(SELECT count(*) FROM filtered)),'channels',(SELECT coalesce(jsonb_object_agg(channel,n),'{}') FROM(SELECT channel,count(*) n FROM filtered GROUP BY channel)x)) INTO result;
RETURN result;
END
$func$;