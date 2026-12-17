-- Reversible database test: run the complete script; never invokes providers.
BEGIN;
SELECT set_config('request.jwt.claims','{"role":"service_role","sub":"00dfb920-6a80-49e6-9e27-b06322da8ba7"}',true);
DO $$
DECLARE lid uuid:=gen_random_uuid(); actor uuid:='00dfb920-6a80-49e6-9e27-b06322da8ba7'; reservation uuid;
 sent uuid; enrolment uuid; seq uuid; reply_data jsonb; n integer; blocked boolean:=false;
BEGIN
 INSERT INTO public.leads(id,full_name,email,phone,assigned_to,process,last_call_outcome,source)
 VALUES(lid,'Channel verification only','channel-verification@example.invalid','+447700900998',actor,'funding','interested','Verification only');
 FOR n IN 1..12 LOOP
  reservation:=public.reserve_prospect_call(lid,actor);
  PERFORM public.finish_prospect_call(lid,reservation,true);
 END LOOP;
 ASSERT public.lead_call_allowed(lid),'Twelve calls must remain callable';
 reservation:=public.reserve_prospect_call(lid,actor);
 PERFORM public.finish_prospect_call(lid,reservation,true);
 ASSERT NOT public.lead_call_allowed(lid),'Thirteen calls must stop calling';
 BEGIN PERFORM public.reserve_prospect_call(lid,actor);EXCEPTION WHEN raise_exception THEN blocked:=true;END;
 ASSERT blocked,'The fourteenth unapproved call must be blocked';
 PERFORM set_config('request.jwt.claims','{"role":"authenticated","sub":"00dfb920-6a80-49e6-9e27-b06322da8ba7"}',true);
 PERFORM public.approve_one_prospect_call(lid,'');
 ASSERT public.lead_call_allowed(lid),'Admin approval must allow one extra call without an invented reason requirement';
 PERFORM set_config('request.jwt.claims','{"role":"service_role","sub":"00dfb920-6a80-49e6-9e27-b06322da8ba7"}',true);
 reservation:=public.reserve_prospect_call(lid,actor);
 PERFORM public.finish_prospect_call(lid,reservation,true);
 ASSERT NOT public.lead_call_allowed(lid),'The approved call must not open a new batch';
 -- Historical factual logging remains possible; no dial is performed by inserting a log.
 INSERT INTO public.call_logs(lead_id,caller_id,outcome) VALUES(lid,actor,'no answer');
 SELECT id INTO seq FROM public.follow_up_sequences WHERE product='funding' AND direction='outbound' LIMIT 1;
 INSERT INTO public.follow_up_enrolments(lead_id,product,process,direction,sequence_id,enrolled_by,agent_id)
 VALUES(lid,'funding','funding','outbound',seq,actor,actor) RETURNING id INTO enrolment;
 INSERT INTO public.follow_up_tasks(enrolment_id,lead_id,step,channel,due_at,status)
 VALUES(enrolment,lid,1,'email',now(),'due'),(enrolment,lid,1,'call_script',now(),'due'),(enrolment,lid,1,'whatsapp',now(),'due'),(enrolment,lid,1,'sms',now(),'due');
 INSERT INTO public.lead_emails(lead_id,kind,sender_email,to_email,subject,body,sent_by)
 VALUES(lid,'funding','verification@example.invalid','channel-verification@example.invalid','Verification only','Database test; no email was sent',actor) RETURNING id INTO sent;
 reply_data:=jsonb_build_object('lead_email_id',sent,'lead_id',lid,'kind','funding','gmail_message_id','verification-'||lid,'gmail_thread_id','verification-thread','from_email','channel-verification@example.invalid','body','No thanks, not interested','received_at',now(),'classification','negative');
 ASSERT public.record_screened_email_reply(reply_data),'First reply must be recorded';
 ASSERT NOT public.record_screened_email_reply(reply_data),'Duplicate reply must change nothing';
 ASSERT NOT public.lead_email_follow_up_open(lid),'Negative reply must stop automated email';
 ASSERT (SELECT contact_stopped_at IS NULL FROM public.leads WHERE id=lid),'Negative email must not fabricate an all-channel opt-out';
 ASSERT (SELECT status='skipped' FROM public.follow_up_tasks WHERE enrolment_id=enrolment AND channel='email'),'Pending email must stop';
 ASSERT (SELECT bool_and(status='due') FROM public.follow_up_tasks WHERE enrolment_id=enrolment AND channel IN ('call_script','whatsapp')),'Email refusal must not cancel calls or WhatsApp';
 ASSERT (SELECT status='blocked' FROM public.follow_up_tasks WHERE enrolment_id=enrolment AND channel='sms'),'Email refusal must preserve the existing SMS consent block';
 ASSERT (SELECT state='active' FROM public.follow_up_enrolments WHERE id=enrolment),'Email-only refusal must not stop the shared enrolment';
 FOR n IN 0..4 LOOP
  INSERT INTO public.sms_messages(lead_id,phone,direction,step,body,state) VALUES(lid,'+447700900998','outbound',n,'Verification only; no SMS was sent','failed');
 END LOOP;
 blocked:=false;
 BEGIN INSERT INTO public.sms_messages(lead_id,phone,direction,step,body,state) VALUES(lid,'+447700900998','outbound',4,'Verification only','failed');EXCEPTION WHEN raise_exception THEN blocked:=true;END;
 ASSERT blocked,'A sixth SMS must be blocked independently of calling and email';
 reply_data:=reply_data||jsonb_build_object('gmail_message_id','positive-'||lid,'body','Yes, tell me more','classification','positive','received_at',now()+interval '1 minute');
 PERFORM public.record_screened_email_reply(reply_data);
 ASSERT EXISTS(SELECT 1 FROM jsonb_array_elements(public.member_follow_up_reminders(actor,lid,'all','email',0)->'rows')r WHERE r->>'channel'='email'),'Positive reply must appear for the member';
 reply_data:=reply_data||jsonb_build_object('gmail_message_id','amber-'||lid,'body','Could you explain?','classification','amber','received_at',now()+interval '2 minutes');
 PERFORM public.record_screened_email_reply(reply_data);
 ASSERT EXISTS(SELECT 1 FROM jsonb_array_elements(public.member_follow_up_reminders(actor,lid,'all','email',0)->'rows')r WHERE r->>'channel'='email'),'Amber reply must appear for the member';
 reply_data:=reply_data||jsonb_build_object('gmail_message_id','bounce-'||lid,'body','Action: failed','classification','bounce','received_at',now()+interval '3 minutes');
 PERFORM public.record_screened_email_reply(reply_data);
 ASSERT NOT public.lead_email_follow_up_open(lid),'Bounce must stop automated email';
 ASSERT (public.member_follow_up_reminders(actor,lid,'all','email',0)->>'total')::integer=0,'Bounce must not appear as a member email follow-up';
 PERFORM set_config('request.jwt.claims','{"role":"authenticated","sub":"00dfb920-6a80-49e6-9e27-b06322da8ba7"}',true);
 PERFORM public.set_member_process_track(actor,'funding','outbound',true);
 PERFORM public.set_member_process_track(actor,'funding','inbound',false);
 ASSERT public.member_process_selected(actor,'funding','outbound'),'Outbound Funding selection must be saved';
 ASSERT NOT public.member_process_selected(actor,'funding','inbound'),'Outbound Funding must not grant Inbound Funding';
 ASSERT EXISTS(SELECT 1 FROM jsonb_array_elements(public.agent_prospect_tracks(actor,'all',0,'outbound')->'rows')r WHERE r->>'id'=lid::text),'Selected process prospect must appear';
 PERFORM public.set_member_process_track(actor,'funding','outbound',false);
 ASSERT NOT EXISTS(SELECT 1 FROM jsonb_array_elements(public.agent_prospect_tracks(actor,'all',0,'outbound')->'rows')r WHERE r->>'id'=lid::text),'Unselected process prospect must disappear';
 PERFORM set_config('request.jwt.claims','{"role":"authenticated","sub":"0eedd136-dae5-4669-99b2-f5cceaef4b35"}',true);
 blocked:=false;
 BEGIN PERFORM public.set_member_process_track('0eedd136-dae5-4669-99b2-f5cceaef4b35','funding','outbound',true);EXCEPTION WHEN raise_exception THEN blocked:=true;END;
 ASSERT blocked,'Members must not choose their own assigned processes';
 blocked:=false;
 BEGIN PERFORM public.approve_one_prospect_call(lid,'');EXCEPTION WHEN raise_exception THEN blocked:=true;END;
 ASSERT blocked,'Members must not approve extra calls';
 blocked:=false;
 BEGIN PERFORM public.agent_prospect_tracks(actor,'all',0,'outbound');EXCEPTION WHEN raise_exception THEN blocked:=true;END;
 ASSERT blocked,'Members must not read another member’s private process schedule';
END $$;
ROLLBACK;