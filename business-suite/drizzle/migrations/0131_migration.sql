CREATE OR REPLACE FUNCTION public.follow_up_lead_sms_consent(p_lead uuid, p_note text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$ DECLARE l public.leads;p text;r uuid;e uuid;BEGIN
SELECT * INTO l FROM public.leads WHERE id=p_lead FOR UPDATE;
IF l.id IS NULL THEN RAISE EXCEPTION 'Lead not found.';END IF;
IF NOT public.follow_up_access(p_lead) THEN RAISE EXCEPTION 'Only the assigned caller or a manager can record consent for this lead.';END IF;
IF l.assigned_to IS NULL THEN RAISE EXCEPTION 'Assign this lead to a caller before recording consent.';END IF;
IF NOT public.lead_contact_open(p_lead) THEN RAISE EXCEPTION 'This customer has opted out or contact is stopped, so consent cannot be recorded here.';END IF;
IF NOT public.follow_up_eligible(p_lead) THEN RAISE EXCEPTION 'Log the call outcome first — consent can only be recorded for a called prospect.';END IF;
IF length(trim(coalesce(p_note,'')))<10 OR length(p_note)>1000 THEN RAISE EXCEPTION 'Write 10–1000 characters about when and how the customer agreed.';END IF;
SELECT id INTO e FROM public.follow_up_enrolments WHERE lead_id=p_lead AND state IN ('active','paused');
IF e IS NOT NULL THEN PERFORM public.follow_up_record_consent(e,'sms',p_note);RETURN;END IF;
p:=regexp_replace(coalesce(l.phone,''),'[^0-9]','','g');
IF length(p)<8 THEN RAISE EXCEPTION 'This lead needs a valid phone number first.';END IF;
IF p LIKE '0%' THEN p:='44'||substring(p FROM 2);END IF;p:='+'||p;
SELECT id INTO r FROM public.sms_sequence_runs WHERE phone=p FOR UPDATE;
IF r IS NULL THEN INSERT INTO public.sms_sequence_runs(lead_id,agent_id,phone,started_at,consent_at,consent_note,messages,due_at,state) VALUES(p_lead,l.assigned_to,p,now(),now(),p_note,'["","","","",""]',now(),'blocked');
ELSE UPDATE public.sms_sequence_runs SET consent_at=now(),consent_note=p_note WHERE id=r AND lead_id=p_lead AND state NOT IN ('sending','unresolved');
IF NOT FOUND THEN RAISE EXCEPTION 'This phone number is already used by another lead''s SMS schedule — ask an Admin to review.';END IF;END IF;
INSERT INTO public.lead_events(lead_id,actor_id,type,detail) VALUES(p_lead,auth.uid(),'follow_up_engine','SMS consent recorded by caller: '||p_note);
END $function$;