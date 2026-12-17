-- Run as a privileged database test. Everything is rolled back; no provider calls.
BEGIN;
DO $$
DECLARE
  previous_member uuid;
  next_member uuid;
  prospect uuid := gen_random_uuid();
  sequence uuid;
  enrolment uuid := gen_random_uuid();
  email_record uuid := gen_random_uuid();
  at_time timestamptz := '2099-11-25 12:23:00+00';
  agreed timestamptz := '2026-11-25 04:06:00+00';
BEGIN
  SELECT p.id INTO previous_member FROM public.profiles p
    JOIN public.user_roles r ON r.user_id=p.id
    WHERE r.role='admin' AND p.status='approved' LIMIT 1;
  SELECT id INTO next_member FROM public.profiles
    WHERE status='approved' AND id<>previous_member ORDER BY id LIMIT 1;
  SELECT id INTO sequence FROM public.follow_up_sequences
    WHERE product='funding' AND direction='outbound' AND active ORDER BY id LIMIT 1;
  IF previous_member IS NULL OR next_member IS NULL OR sequence IS NULL THEN
    RAISE EXCEPTION 'Test requires two approved accounts and the existing Funding sequence';
  END IF;

  INSERT INTO public.leads(id,full_name,assigned_to,last_called_at,last_call_outcome,call_status,process,follow_up_at,follow_up_note)
    VALUES(prospect,'Whole-card escalation test — DO NOT CONTACT',previous_member,now(),'interested','called','funding',at_time,'Keep every channel with this prospect');
  INSERT INTO public.call_logs(lead_id,caller_id,outcome,notes)
    VALUES(prospect,previous_member,'interested','Original caller history must not be reassigned');
  INSERT INTO public.follow_up_enrolments(id,lead_id,product,sequence_id,agent_id,state,current_step,next_due_at,process)
    VALUES(enrolment,prospect,'funding',sequence,previous_member,'paused',1,at_time,'funding');
  INSERT INTO public.follow_up_tasks(enrolment_id,lead_id,step,channel,due_at,status)
    SELECT enrolment,prospect,1,channel,at_time,'blocked'
    FROM unnest(ARRAY['call_script','email','whatsapp','sms']) AS channel;
  INSERT INTO public.sms_sequence_runs(lead_id,agent_id,phone,started_at,consent_note,messages,due_at,state,consent_agreed_at)
    VALUES(prospect,previous_member,'+441632960982',now(),'Synthetic explicit consent; never contact this test prospect','["Test 1","Test 2","Test 3","Test 4","Test 5"]',at_time,'blocked',agreed);
  INSERT INTO public.whatsapp_sequence_runs(lead_id,agent_id,phone,agent_name,client_name,amount,consent_at,started_at,due_at,state)
    VALUES(prospect,previous_member,'441632960982','Original member','Test prospect','40000',now(),now(),at_time,'blocked');
  INSERT INTO public.lead_emails(id,lead_id,kind,sender_email,to_email,subject,body,sent_by)
    VALUES(email_record,prospect,'funding','test@example.invalid','test@example.invalid','Rolled-back test history','Not sent',previous_member);
  INSERT INTO public.funding_sequence_runs(lead_id,first_email_id,agent_id,agent_name,recipient_email,started_at,due_at,state)
    VALUES(prospect,email_record,previous_member,'Original member','test@example.invalid',now(),at_time,'blocked');

  PERFORM set_config('app.follow_up_override','on',true);
  UPDATE public.leads SET assigned_to=next_member WHERE id=prospect;
  PERFORM set_config('app.follow_up_override','',true);

  IF NOT EXISTS(SELECT 1 FROM public.leads WHERE id=prospect AND assigned_to=next_member AND follow_up_at=at_time AND follow_up_note='Keep every channel with this prospect')
    OR EXISTS(SELECT 1 FROM public.leads WHERE id=prospect AND assigned_to=previous_member) THEN
    RAISE EXCEPTION 'Whole card did not move, or its date/note changed';
  END IF;
  IF EXISTS(SELECT 1 FROM public.follow_up_enrolments WHERE lead_id=prospect AND (agent_id<>next_member OR state<>'paused' OR current_step<>1 OR next_due_at<>at_time))
    OR EXISTS(SELECT 1 FROM public.sms_sequence_runs WHERE lead_id=prospect AND (agent_id<>next_member OR state<>'blocked' OR due_at<>at_time OR consent_agreed_at<>agreed))
    OR EXISTS(SELECT 1 FROM public.whatsapp_sequence_runs WHERE lead_id=prospect AND (agent_id<>next_member OR state<>'blocked' OR due_at<>at_time))
    OR EXISTS(SELECT 1 FROM public.funding_sequence_runs WHERE lead_id=prospect AND (agent_id<>next_member OR state<>'blocked' OR due_at<>at_time)) THEN
    RAISE EXCEPTION 'A follow-up channel stayed with the old member or its schedule/consent restarted';
  END IF;
  IF (SELECT count(DISTINCT t.channel) FROM public.follow_up_tasks t JOIN public.leads l ON l.id=t.lead_id WHERE l.id=prospect AND l.assigned_to=next_member AND t.due_at=at_time AND t.status='blocked')<>4 THEN
    RAISE EXCEPTION 'The new owner did not receive all four unchanged follow-up channels';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.call_logs WHERE lead_id=prospect AND caller_id=previous_member)
    OR NOT EXISTS(SELECT 1 FROM public.lead_emails WHERE id=email_record AND sent_by=previous_member) THEN
    RAISE EXCEPTION 'Original caller/sender history was incorrectly reassigned';
  END IF;
END;
$$;
ROLLBACK;