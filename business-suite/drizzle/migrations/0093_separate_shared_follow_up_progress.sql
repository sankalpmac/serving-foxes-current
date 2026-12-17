ALTER TABLE public.lead_emails ADD COLUMN follow_up_task_id uuid REFERENCES public.follow_up_tasks(id);
ALTER TABLE public.whatsapp_messages ADD COLUMN follow_up_task_id uuid REFERENCES public.follow_up_tasks(id);
ALTER TABLE public.sms_messages ADD COLUMN follow_up_task_id uuid REFERENCES public.follow_up_tasks(id);
ALTER TABLE public.call_logs ADD COLUMN follow_up_task_id uuid REFERENCES public.follow_up_tasks(id);
CREATE UNIQUE INDEX follow_up_email_record_once ON public.lead_emails(follow_up_task_id) WHERE follow_up_task_id IS NOT NULL;
CREATE UNIQUE INDEX follow_up_whatsapp_record_once ON public.whatsapp_messages(follow_up_task_id) WHERE follow_up_task_id IS NOT NULL;
CREATE UNIQUE INDEX follow_up_sms_record_once ON public.sms_messages(follow_up_task_id) WHERE follow_up_task_id IS NOT NULL;
CREATE UNIQUE INDEX follow_up_call_record_once ON public.call_logs(follow_up_task_id) WHERE follow_up_task_id IS NOT NULL;
CREATE OR REPLACE FUNCTION public.follow_up_attempt_stop() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN RETURN NEW;END $$;
COMMENT ON FUNCTION public.follow_up_attempt_stop() IS 'Shared engine progress is independent of legacy attempts; terminal outcomes and replies still stop it.';
CREATE OR REPLACE FUNCTION public.count_followup_attempt() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN IF NEW.follow_up_task_id IS NOT NULL THEN RETURN NEW;END IF;IF TG_TABLE_NAME='whatsapp_messages' THEN IF NEW.direction<>'outbound' OR NEW.provider_id IS NULL OR NEW.state NOT IN ('accepted','sent','delivered','read') THEN RETURN NEW;END IF;IF TG_OP='UPDATE' AND OLD.provider_id IS NOT NULL THEN RETURN NEW;END IF;END IF;UPDATE public.leads SET follow_up_attempts=least(follow_up_attempts+1,13) WHERE id=NEW.lead_id AND follow_up_at IS NOT NULL;RETURN NEW;END $$;
CREATE FUNCTION public.follow_up_tag_call() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN SELECT t.id INTO NEW.follow_up_task_id FROM public.follow_up_tasks t JOIN public.follow_up_enrolments e ON e.id=t.enrolment_id WHERE t.lead_id=NEW.lead_id AND t.channel='call_script' AND t.status='due' AND t.due_at<=now() AND e.state='active' ORDER BY t.due_at LIMIT 1;RETURN NEW;END $$;
REVOKE ALL ON FUNCTION public.follow_up_tag_call() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER follow_up_tag_call BEFORE INSERT ON public.call_logs FOR EACH ROW EXECUTE FUNCTION public.follow_up_tag_call();
DO $$ DECLARE definition text;BEGIN SELECT pg_get_functiondef('public.enroll_leads(uuid[],public.follow_up_product)'::regprocedure) INTO definition;definition:=replace(definition,$old$ELSIF l.follow_up_attempts>=13 THEN reason:='Existing thirteen-attempt cycle completed';$old$,'');EXECUTE definition;
SELECT pg_get_functiondef('public.sms_message_effects()'::regprocedure) INTO definition;definition:=replace(definition,$old$ELSIF NEW.direction='outbound' AND NEW.provider_id IS NOT NULL$old$,$new$ELSIF NEW.direction='outbound' AND NEW.follow_up_task_id IS NULL AND NEW.provider_id IS NOT NULL$new$);EXECUTE definition;
SELECT pg_get_functiondef('public.retain_followup_cycle()'::regprocedure) INTO definition;definition:=replace(definition,$old$IF OLD.follow_up_at IS NOT NULL THEN
  IF NEW.last_call_outcome$old$,$new$IF EXISTS(SELECT 1 FROM public.follow_up_enrolments WHERE lead_id=NEW.id AND state IN ('active','paused','pending','blocked')) AND NEW.last_call_outcome IS NOT DISTINCT FROM OLD.last_call_outcome THEN RETURN NEW;END IF;
 IF OLD.follow_up_at IS NOT NULL THEN
  IF NEW.last_call_outcome$new$);EXECUTE definition;END $$;