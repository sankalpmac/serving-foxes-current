-- Reversible checks only. No provider calls, no changes to real prospects.
BEGIN;
SELECT set_config('request.jwt.claims','{"role":"service_role"}',true);
DO $$
DECLARE actor uuid;lid uuid:=gen_random_uuid();blocked_id uuid:=gen_random_uuid(); denied boolean:=false;at_time timestamptz:=now()+interval '12 hours';
BEGIN
 SELECT p.id INTO actor FROM public.profiles p WHERE p.status='approved' AND EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=p.id AND r.role='member') ORDER BY p.id LIMIT 1;
 ASSERT actor IS NOT NULL,'An approved member is required for reversible checks';
 ASSERT public.prospect_followup_eligible('callback',13,true),'Callbacks remain open after thirteen attempts';
 ASSERT public.prospect_followup_eligible('interested',30,true),'Interested conversations remain open after thirty attempts';
 ASSERT public.prospect_followup_eligible('no answer',13,true),'A missed call does not close the conversation';
 ASSERT NOT public.prospect_followup_eligible('won',2,true),'A member-recorded win closes follow-ups';
 ASSERT NOT public.prospect_followup_eligible('not interested',2,true),'Customer closure ends follow-ups';
 ASSERT NOT public.prospect_followup_eligible('interested',2,false),'Opt-outs remain excluded';
 INSERT INTO public.leads(id,full_name,phone,email,assigned_to,last_call_outcome,last_called_at,follow_up_at,call_started_count,additional_contacts,source)
 VALUES(lid,'Reversible conversation verification','+442079460996','reversible@example.invalid',actor,'callback',now(),at_time,13,'[{"name":"Extra","phone":"+447700900996","email":""}]','Verification only');
 PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',actor)::text,true);
 ASSERT NOT public.lead_call_allowed(lid),'Thirteen-call limit is unchanged';
 ASSERT public.member_follow_up_reminders(actor,lid,'all','all',0)->>'total'='1','A capped callback stays in Follow-ups';
 ASSERT public.saved_whatsapp_recipient(lid,'07700900996')='447700900996','Saved additional number is selectable';
 BEGIN PERFORM public.saved_whatsapp_recipient(lid,'07700900995');EXCEPTION WHEN raise_exception THEN denied:=true;END;
 ASSERT denied,'An unsaved recipient is refused';
 UPDATE public.leads SET last_call_outcome='no answer' WHERE id=lid;
 ASSERT (SELECT follow_up_at=at_time FROM public.leads WHERE id=lid),'A missed call preserves the saved appointment';
 ASSERT public.member_follow_up_reminders(actor,lid,'all','all',0)->>'total'='1','A missed call keeps the conversation visible';
 UPDATE public.leads SET phone=NULL WHERE id=lid;
 denied:=false;
 BEGIN PERFORM public.saved_whatsapp_recipient(lid,'07700900995');EXCEPTION WHEN raise_exception THEN denied:=true;END;
 ASSERT denied,'A blank primary number cannot bypass the saved-number check';
 PERFORM set_config('request.jwt.claims',jsonb_build_object('role','service_role','sub',actor)::text,true);
 INSERT INTO public.leads(id,full_name,phone,contact_stopped_at,source) VALUES(blocked_id,'Reversible opt-out verification','+447700900996',now(),'Verification only');
 PERFORM set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',actor)::text,true);
 denied:=false;
 BEGIN PERFORM public.saved_whatsapp_recipient(lid,'07700900996');EXCEPTION WHEN raise_exception THEN denied:=true;END;
 ASSERT denied,'A saved additional number with an existing opt-out cannot be selected for sending';
 PERFORM public.finish_prospect_conversation(lid,true,'Reversible win check');
 ASSERT (SELECT last_call_outcome='won' AND follow_up_at IS NULL FROM public.leads WHERE id=lid),'Win is saved without a call';
 ASSERT public.member_follow_up_reminders(actor,lid,'all','all',0)->>'total'='0','Won prospect leaves Follow-ups';
 ASSERT NOT EXISTS(SELECT 1 FROM public.call_logs WHERE lead_id=lid),'Recording a win never invents a call';
 ASSERT NOT EXISTS(SELECT 1 FROM public.whatsapp_messages WHERE lead_id=lid),'Checks send no WhatsApp messages';
END $$;
ROLLBACK;