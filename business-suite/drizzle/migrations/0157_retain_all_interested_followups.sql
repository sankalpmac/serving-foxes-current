CREATE OR REPLACE FUNCTION public.prospect_followup_eligible(p_outcome text,p_attempts integer,p_contact_open boolean) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=public AS $$ SELECT coalesce(p_contact_open AND (p_outcome='interested' OR (p_outcome='callback' AND p_attempts<13)),false) $$;
DO $$ DECLARE d text; old text; replacement text; n text; BEGIN
 SELECT pg_get_functiondef('public.member_follow_up_reminders(uuid,uuid,text,text,integer)'::regprocedure) INTO d;
 old := 'AND NOT EXISTS(SELECT 1 FROM public.whatsapp_messages r WHERE r.lead_id=l.id AND r.direction=''inbound'' AND public.follow_up_declined(r.body)) AND NOT EXISTS(SELECT 1 FROM public.sms_messages r WHERE r.lead_id=l.id AND r.direction=''inbound'' AND public.follow_up_declined(r.body))';
 IF position(old IN d)=0 THEN RAISE EXCEPTION 'Reminder decline filter changed'; END IF;
 d:=replace(d,old,'AND (l.last_call_outcome=''interested'' OR (NOT EXISTS(SELECT 1 FROM public.whatsapp_messages r WHERE r.lead_id=l.id AND r.direction=''inbound'' AND public.follow_up_declined(r.body)) AND NOT EXISTS(SELECT 1 FROM public.sms_messages r WHERE r.lead_id=l.id AND r.direction=''inbound'' AND public.follow_up_declined(r.body))))');
 old := '), dedup AS MATERIALIZED(SELECT DISTINCT ON (lead_id,channel) * FROM member_channels';
 replacement := $r$), retained_channels AS (SELECT * FROM member_channels UNION ALL SELECT l.id,'call_script',CASE WHEN l.follow_up_at IS NOT NULL AND isfinite(l.follow_up_at) THEN l.follow_up_at ELSE coalesce(l.last_call,l.last_called_at,l.created_at) END,NULL::uuid,'Interested prospect',CASE WHEN NOT public.lead_call_remaining(l.id) THEN 'Calling paused pending Admin approval' WHEN l.follow_up_at IS NULL OR NOT isfinite(l.follow_up_at) THEN 'Follow-up date needed' END,5 FROM scoped l WHERE l.last_call_outcome='interested'), dedup AS MATERIALIZED(SELECT DISTINCT ON (lead_id,channel) * FROM retained_channels$r$;
 IF position(old IN d)=0 THEN RAISE EXCEPTION 'Reminder deduplication changed'; END IF;
 d:=replace(d,old,replacement); EXECUTE d;
 FOREACH n IN ARRAY ARRAY['performance_followup_summary','performance_followup_page'] LOOP
 SELECT pg_get_functiondef(oid) INTO d FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname=n;
 old := '(l.last_call_outcome IN (''interested'',''callback'') AND public.lead_call_remaining(l.id))';
 IF position(old IN d)=0 THEN RAISE EXCEPTION 'Performance follow-up filter changed'; END IF;
 d:=replace(d,old,'(public.lead_contact_open(l.id) AND (l.last_call_outcome=''interested'' OR (l.last_call_outcome=''callback'' AND public.lead_call_remaining(l.id))))'); EXECUTE d;
 END LOOP;
 SELECT pg_get_functiondef('public.agent_prospect_tracks(uuid,text,integer,public.follow_up_direction)'::regprocedure) INTO d;
 IF position('AND public.follow_up_eligible(id)' IN d)=0 THEN RAISE EXCEPTION 'Agent track eligibility changed'; END IF;
 d:=replace(d,'AND public.follow_up_eligible(id)','AND (l.last_call_outcome=''interested'' OR public.follow_up_eligible(id))'); EXECUTE d;
 SELECT pg_get_functiondef('public.agent_prospect_schedule(uuid,text,integer)'::regprocedure) INTO d;
 IF position('AND l.follow_up_attempts<13' IN d)=0 THEN RAISE EXCEPTION 'Agent schedule filter changed'; END IF;
 d:=replace(d,'AND l.follow_up_attempts<13','AND (l.last_call_outcome=''interested'' OR l.follow_up_attempts<13)'); EXECUTE d;
END $$;