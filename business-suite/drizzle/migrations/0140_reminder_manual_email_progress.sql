CREATE OR REPLACE FUNCTION public.follow_up_declined(p_text text) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=public AS $$ SELECT lower(trim(coalesce(p_text,''))) ~ '^(no([,.! ]|$)|no thanks|no thank you|not interested|not needed|not required|decline|i decline|i am not interested|i''m not interested|please stop|stop([.! ]|$)|unsubscribe|do not contact|don''t contact|i don''t want|i do not want)'; $$;
REVOKE ALL ON FUNCTION public.follow_up_declined(text) FROM PUBLIC,anon;GRANT EXECUTE ON FUNCTION public.follow_up_declined(text) TO authenticated,service_role;
DO $$ DECLARE d text; BEGIN SELECT pg_get_functiondef('public.member_follow_up_reminders(uuid,uuid,text,text,integer)'::regprocedure) INTO d;
IF position('AND replace(lower(coalesce(l.last_call_outcome' in d)=0 THEN RAISE EXCEPTION 'Reminder scope not found';END IF;
d:=replace(d,'AND replace(lower(coalesce(l.last_call_outcome','AND NOT EXISTS(SELECT 1 FROM public.whatsapp_messages r WHERE r.lead_id=l.id AND r.direction=''inbound'' AND public.follow_up_declined(r.body)) AND NOT EXISTS(SELECT 1 FROM public.sms_messages r WHERE r.lead_id=l.id AND r.direction=''inbound'' AND public.follow_up_declined(r.body)) AND NOT EXISTS(SELECT 1 FROM public.lead_email_replies r WHERE r.lead_id=l.id AND public.follow_up_declined(r.body)) AND replace(lower(coalesce(l.last_call_outcome');
d:=replace(d,'IF p_page IS NULL','IF p_bucket IS NULL OR p_channel IS NULL OR p_page IS NULL');EXECUTE d;END $$;
CREATE OR REPLACE FUNCTION public.reminder_email_recorded() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE pending public.funding_sequence_runs;next_gap integer;task_id uuid; BEGIN
IF NEW.follow_up_task_id IS NOT NULL THEN RETURN NEW; END IF;
IF NEW.template_id IS NOT NULL THEN
 SELECT t.id INTO task_id FROM public.follow_up_tasks t JOIN public.follow_up_enrolments e ON e.id=t.enrolment_id JOIN public.follow_up_templates f ON f.legacy_template_id=NEW.template_id AND f.product=e.product AND f.channel='email' AND f.step_stage=(SELECT stage FROM public.follow_up_steps WHERE sequence_id=e.sequence_id AND step=t.step) AND (f.step IS NULL OR f.step=t.step)
 WHERE t.lead_id=NEW.lead_id AND t.channel='email' AND t.step=e.current_step AND e.state='active' AND t.status='due' AND t.reserved_at IS NULL AND t.due_at<=NEW.sent_at ORDER BY t.due_at LIMIT 1 FOR UPDATE OF t;
 IF task_id IS NOT NULL THEN UPDATE public.follow_up_tasks SET status='done',done_at=NEW.sent_at,done_by=NEW.sent_by,provider_id=NEW.gmail_message_id,subject_snapshot=NEW.subject,body_snapshot=NEW.body,result_note='Email sent by member' WHERE id=task_id; END IF;
END IF;
IF NEW.kind='funding' AND NEW.template_id IS NOT NULL THEN
 SELECT r.* INTO pending FROM public.funding_sequence_runs r JOIN public.funding_sequence_steps s ON s.step=r.next_step AND s.template_id=NEW.template_id WHERE r.lead_id=NEW.lead_id AND r.state='pending' AND r.first_email_id<>NEW.id ORDER BY r.started_at DESC LIMIT 1 FOR UPDATE OF r;
 IF pending.id IS NOT NULL THEN
  IF pending.next_step>=13 THEN UPDATE public.funding_sequence_runs SET state='completed',next_step=14,last_error=NULL WHERE id=pending.id;
  ELSE SELECT gap_days INTO next_gap FROM public.funding_sequence_steps WHERE step=pending.next_step+1;IF next_gap IS NULL THEN RAISE EXCEPTION 'Next email follow-up day is not configured';END IF;
  UPDATE public.funding_sequence_runs SET next_step=pending.next_step+1,due_at=NEW.sent_at+make_interval(days=>next_gap),last_error=NULL WHERE id=pending.id;END IF;
 END IF;
END IF;
RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.reminder_email_recorded() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER reminder_email_recorded AFTER INSERT ON public.lead_emails FOR EACH ROW EXECUTE FUNCTION public.reminder_email_recorded();