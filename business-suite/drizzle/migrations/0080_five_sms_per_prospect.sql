CREATE OR REPLACE FUNCTION public.claim_sms_sequence() RETURNS SETOF public.sms_sequence_runs LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 UPDATE public.sms_sequence_runs SET state='unresolved',last_error='Interrupted send; review Twilio before retrying',updated_at=now() WHERE state='sending' AND claimed_at<now()-interval '10 minutes';
 UPDATE public.sms_sequence_runs r SET state='completed',last_error=NULL,updated_at=now() WHERE state='pending' AND (next_step>=5 OR (SELECT count(*) FROM public.sms_messages m WHERE m.direction='outbound' AND m.provider_id IS NOT NULL AND (m.lead_id=r.lead_id OR m.phone=r.phone))>=5);
 UPDATE public.sms_sequence_runs r SET state='stopped',last_error='Prospect no longer eligible',updated_at=now() WHERE state='pending' AND NOT EXISTS(SELECT 1 FROM public.leads l WHERE l.id=r.lead_id AND l.last_call_outcome IN ('interested','callback') AND l.follow_up_attempts<13 AND public.lead_contact_open(l.id));
 RETURN QUERY UPDATE public.sms_sequence_runs SET state='sending',claimed_at=now(),updated_at=now() WHERE id IN(SELECT id FROM public.sms_sequence_runs WHERE state='pending' AND due_at<=now() AND next_step<5 ORDER BY due_at FOR UPDATE SKIP LOCKED LIMIT 5) RETURNING *;
END $$;
REVOKE ALL ON FUNCTION public.claim_sms_sequence() FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.claim_sms_sequence() TO service_role;
ALTER TABLE public.sms_sequence_runs ADD CONSTRAINT sms_five_messages CHECK(jsonb_typeof(messages)='array' AND jsonb_array_length(messages)=5) NOT VALID;
CREATE FUNCTION public.guard_five_sms() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 IF NEW.direction='outbound' THEN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.phone,0));
 IF NEW.step IS NULL OR NEW.step<0 OR NEW.step>=5 OR (SELECT count(*) FROM public.sms_messages m WHERE m.direction='outbound' AND (m.phone=NEW.phone OR m.lead_id=NEW.lead_id))>=5 THEN RAISE EXCEPTION 'This prospect has reached the five-message SMS limit'; END IF;
 END IF; RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_five_sms() FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.guard_five_sms() TO service_role;
CREATE TRIGGER sms_five_limit BEFORE INSERT ON public.sms_messages FOR EACH ROW EXECUTE FUNCTION public.guard_five_sms();