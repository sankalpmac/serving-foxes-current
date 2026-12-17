CREATE TABLE public.whatsapp_sequence_runs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE, phone text NOT NULL UNIQUE, agent_id uuid NOT NULL REFERENCES public.profiles(id), client_name text NOT NULL, agent_name text NOT NULL, amount text NOT NULL, consent_at timestamptz NOT NULL DEFAULT now(), started_at timestamptz NOT NULL DEFAULT now(), next_step integer NOT NULL DEFAULT 0 CHECK(next_step BETWEEN 0 AND 14), due_at timestamptz NOT NULL DEFAULT now(), state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','sending','stopped','completed','blocked','unresolved')), claimed_at timestamptz, last_error text, updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.whatsapp_sequence_runs TO authenticated; GRANT ALL ON public.whatsapp_sequence_runs TO service_role;
ALTER TABLE public.whatsapp_sequence_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY whatsapp_sequence_read ON public.whatsapp_sequence_runs FOR SELECT TO authenticated USING(public.is_approved(auth.uid()) AND (agent_id=auth.uid() OR public.is_manager(auth.uid())));
CREATE INDEX whatsapp_sequence_due ON public.whatsapp_sequence_runs(due_at) WHERE state='pending';
ALTER TABLE public.whatsapp_messages ADD COLUMN sequence_run_id uuid REFERENCES public.whatsapp_sequence_runs(id) ON DELETE SET NULL, ADD COLUMN sequence_step integer;
CREATE UNIQUE INDEX whatsapp_sequence_message_once ON public.whatsapp_messages(sequence_run_id,sequence_step) WHERE sequence_run_id IS NOT NULL;
CREATE FUNCTION public.stop_whatsapp_sequence_reply() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 IF NEW.direction='inbound' THEN UPDATE public.whatsapp_sequence_runs SET state='stopped',last_error='Prospect replied',updated_at=now() WHERE phone=NEW.phone AND state NOT IN ('stopped','completed'); END IF; RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.stop_whatsapp_sequence_reply() FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.stop_whatsapp_sequence_reply() TO service_role;
CREATE TRIGGER stop_whatsapp_sequence_reply AFTER INSERT ON public.whatsapp_messages FOR EACH ROW EXECUTE FUNCTION public.stop_whatsapp_sequence_reply();
CREATE FUNCTION public.claim_whatsapp_sequence() RETURNS SETOF public.whatsapp_sequence_runs LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 UPDATE public.whatsapp_sequence_runs SET state='unresolved',last_error='Interrupted send; check message before retrying',updated_at=now() WHERE state='sending' AND claimed_at<now()-interval '15 minutes';
 UPDATE public.whatsapp_sequence_runs r SET state='stopped',last_error='Prospect replied',updated_at=now() WHERE state='pending' AND EXISTS(SELECT 1 FROM public.whatsapp_messages m WHERE m.phone=r.phone AND m.direction='inbound' AND m.occurred_at>=r.started_at);
 RETURN QUERY UPDATE public.whatsapp_sequence_runs SET state='sending',claimed_at=now(),updated_at=now() WHERE id IN(SELECT id FROM public.whatsapp_sequence_runs WHERE state='pending' AND due_at<=now() ORDER BY due_at FOR UPDATE SKIP LOCKED LIMIT 3) RETURNING *;
 END $$;
REVOKE ALL ON FUNCTION public.claim_whatsapp_sequence() FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.claim_whatsapp_sequence() TO service_role;