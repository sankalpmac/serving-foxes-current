CREATE TABLE public.sms_sequence_runs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),lead_id uuid NOT NULL REFERENCES public.leads(id),agent_id uuid NOT NULL REFERENCES public.profiles(id),phone text NOT NULL UNIQUE,started_at timestamptz NOT NULL,consent_at timestamptz NOT NULL DEFAULT now(),consent_note text NOT NULL,messages jsonb NOT NULL,next_step integer NOT NULL DEFAULT 0,due_at timestamptz NOT NULL,state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','sending','stopped','completed','blocked','unresolved')),claimed_at timestamptz,last_error text,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.sms_sequence_runs TO authenticated; GRANT ALL ON public.sms_sequence_runs TO service_role;
ALTER TABLE public.sms_sequence_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY sms_runs_read ON public.sms_sequence_runs FOR SELECT TO authenticated USING(public.is_approved(auth.uid()) AND public.lead_contact_open(lead_id) AND EXISTS(SELECT 1 FROM public.leads l WHERE l.id=lead_id AND (l.assigned_to=auth.uid() OR public.can_view_team(auth.uid()))));
CREATE TABLE public.sms_messages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),lead_id uuid REFERENCES public.leads(id),run_id uuid REFERENCES public.sms_sequence_runs(id),step integer,provider_id text UNIQUE,phone text NOT NULL,direction text NOT NULL CHECK(direction IN ('inbound','outbound')),body text NOT NULL,state text NOT NULL DEFAULT 'reserved',error text,sent_by uuid REFERENCES public.profiles(id),occurred_at timestamptz NOT NULL DEFAULT now(),UNIQUE(run_id,step));
GRANT SELECT ON public.sms_messages TO authenticated; GRANT ALL ON public.sms_messages TO service_role;
ALTER TABLE public.sms_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY sms_messages_read ON public.sms_messages FOR SELECT TO authenticated USING(public.is_approved(auth.uid()) AND lead_id IS NOT NULL AND public.lead_contact_open(lead_id) AND EXISTS(SELECT 1 FROM public.leads l WHERE l.id=lead_id AND (l.assigned_to=auth.uid() OR public.can_view_team(auth.uid()))));
CREATE INDEX sms_pending_due ON public.sms_sequence_runs(due_at) WHERE state='pending'; CREATE INDEX sms_history_lead ON public.sms_messages(lead_id,occurred_at DESC);
CREATE FUNCTION public.claim_sms_sequence() RETURNS SETOF public.sms_sequence_runs LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 UPDATE public.sms_sequence_runs SET state='unresolved',last_error='Interrupted send; review Twilio before retrying',updated_at=now() WHERE state='sending' AND claimed_at<now()-interval '10 minutes';
 UPDATE public.sms_sequence_runs r SET state='stopped',last_error='Prospect no longer eligible',updated_at=now() WHERE state='pending' AND NOT EXISTS(SELECT 1 FROM public.leads l WHERE l.id=r.lead_id AND l.last_call_outcome IN ('interested','callback') AND l.follow_up_attempts<13 AND public.lead_contact_open(l.id));
 RETURN QUERY UPDATE public.sms_sequence_runs SET state='sending',claimed_at=now(),updated_at=now() WHERE id IN(SELECT id FROM public.sms_sequence_runs WHERE state='pending' AND due_at<=now() ORDER BY due_at FOR UPDATE SKIP LOCKED LIMIT 5) RETURNING *;
END $$;
REVOKE ALL ON FUNCTION public.claim_sms_sequence() FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.claim_sms_sequence() TO service_role;
CREATE FUNCTION public.sms_message_effects() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE target uuid; BEGIN
 IF NEW.direction='inbound' AND TG_OP='INSERT' THEN
 FOR target IN SELECT id FROM public.leads WHERE regexp_replace(phone,'[^0-9]','','g')=regexp_replace(NEW.phone,'[^0-9]','','g') LOOP
 UPDATE public.sms_sequence_runs SET state='stopped',last_error='Customer replied',updated_at=now() WHERE lead_id=target AND state IN ('pending','sending');
 IF public.explicit_contact_opt_out(NEW.body) THEN PERFORM public.record_contact_opt_out(target,'sms',NEW.body); END IF;
 END LOOP;
 ELSIF NEW.direction='outbound' AND NEW.provider_id IS NOT NULL AND (TG_OP='INSERT' OR OLD.provider_id IS NULL) THEN
 UPDATE public.leads SET follow_up_attempts=least(follow_up_attempts+1,13) WHERE id=NEW.lead_id AND last_call_outcome IN ('interested','callback');
 END IF; RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.sms_message_effects() FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.sms_message_effects() TO service_role;
CREATE TRIGGER sms_effects AFTER INSERT OR UPDATE ON public.sms_messages FOR EACH ROW EXECUTE FUNCTION public.sms_message_effects();
CREATE FUNCTION public.stop_sms_on_lead_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 IF NEW.contact_stopped_at IS NOT NULL OR NEW.follow_up_attempts>=13 OR NEW.last_call_outcome IS DISTINCT FROM OLD.last_call_outcome THEN UPDATE public.sms_sequence_runs SET state='stopped',last_error='Contact preferences or follow-up cycle changed',updated_at=now() WHERE lead_id=NEW.id AND state IN ('pending','sending'); END IF; RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.stop_sms_on_lead_change() FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.stop_sms_on_lead_change() TO service_role;
CREATE TRIGGER lead_stop_sms AFTER UPDATE ON public.leads FOR EACH ROW EXECUTE FUNCTION public.stop_sms_on_lead_change();
CREATE TRIGGER sms_enrollment_contact_guard BEFORE INSERT OR UPDATE ON public.sms_sequence_runs FOR EACH ROW EXECUTE FUNCTION public.guard_contact_sequence_enrollment();