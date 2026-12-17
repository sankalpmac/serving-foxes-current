CREATE TABLE public.funding_sequence_settings (id integer PRIMARY KEY DEFAULT 1 CHECK(id=1), enabled boolean NOT NULL DEFAULT true, first_template_id uuid REFERENCES public.email_templates(id), updated_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT,UPDATE ON public.funding_sequence_settings TO authenticated; GRANT ALL ON public.funding_sequence_settings TO service_role;
ALTER TABLE public.funding_sequence_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY sequence_settings_read ON public.funding_sequence_settings FOR SELECT TO authenticated USING(public.is_approved(auth.uid()));
CREATE POLICY sequence_settings_admin ON public.funding_sequence_settings FOR UPDATE TO authenticated USING(public.has_role(auth.uid(),'admin')) WITH CHECK(public.has_role(auth.uid(),'admin'));
CREATE TABLE public.funding_sequence_steps (step integer PRIMARY KEY CHECK(step BETWEEN 1 AND 13), template_id uuid NOT NULL UNIQUE REFERENCES public.email_templates(id), gap_days integer NOT NULL CHECK(gap_days IN (2,3)), whatsapp_name text NOT NULL, whatsapp_body text NOT NULL, whatsapp_status text NOT NULL DEFAULT 'DRAFT', updated_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT,UPDATE ON public.funding_sequence_steps TO authenticated; GRANT ALL ON public.funding_sequence_steps TO service_role;
ALTER TABLE public.funding_sequence_steps ENABLE ROW LEVEL SECURITY;
CREATE POLICY sequence_steps_read ON public.funding_sequence_steps FOR SELECT TO authenticated USING(public.is_approved(auth.uid()));
CREATE POLICY sequence_steps_admin ON public.funding_sequence_steps FOR UPDATE TO authenticated USING(public.has_role(auth.uid(),'admin')) WITH CHECK(public.has_role(auth.uid(),'admin'));
CREATE TABLE public.funding_sequence_runs (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), lead_id uuid NOT NULL UNIQUE REFERENCES public.leads(id) ON DELETE CASCADE, first_email_id uuid NOT NULL REFERENCES public.lead_emails(id), agent_id uuid REFERENCES public.profiles(id), agent_name text NOT NULL, recipient_email text NOT NULL, started_at timestamptz NOT NULL, next_step integer NOT NULL DEFAULT 1 CHECK(next_step BETWEEN 1 AND 14), due_at timestamptz NOT NULL, state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','sending','stopped','completed','blocked','unresolved')), claimed_at timestamptz, last_error text, updated_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.funding_sequence_runs TO authenticated; GRANT ALL ON public.funding_sequence_runs TO service_role;
ALTER TABLE public.funding_sequence_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY sequence_runs_read ON public.funding_sequence_runs FOR SELECT TO authenticated USING(public.is_approved(auth.uid()) AND (agent_id=auth.uid() OR public.has_role(auth.uid(),'admin')));
CREATE INDEX funding_sequence_due ON public.funding_sequence_runs(due_at) WHERE state='pending';
CREATE OR REPLACE FUNCTION public.enrol_funding_sequence() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
IF NEW.kind='funding' AND EXISTS(SELECT 1 FROM public.funding_sequence_settings WHERE id=1 AND enabled AND first_template_id=NEW.template_id) AND NOT EXISTS(SELECT 1 FROM public.lead_email_replies WHERE lead_id=NEW.lead_id AND kind='funding') THEN
INSERT INTO public.funding_sequence_runs(lead_id,first_email_id,agent_id,agent_name,recipient_email,started_at,due_at) SELECT NEW.lead_id,NEW.id,NEW.sent_by,coalesce(NEW.sent_by_name,'Serving Foxes'),NEW.to_email,NEW.sent_at,NEW.sent_at+make_interval(days=>gap_days) FROM public.funding_sequence_steps WHERE step=1 ON CONFLICT(lead_id) DO NOTHING;
END IF; RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.enrol_funding_sequence() FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.enrol_funding_sequence() TO service_role;
CREATE TRIGGER enrol_funding_sequence AFTER INSERT ON public.lead_emails FOR EACH ROW EXECUTE FUNCTION public.enrol_funding_sequence();
CREATE OR REPLACE FUNCTION public.stop_funding_sequence_reply() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN IF NEW.kind='funding' THEN UPDATE public.funding_sequence_runs SET state='stopped',last_error='Customer replied',updated_at=now() WHERE lead_id=NEW.lead_id AND state NOT IN ('completed','stopped'); END IF; RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.stop_funding_sequence_reply() FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.stop_funding_sequence_reply() TO service_role;
CREATE TRIGGER stop_funding_sequence_reply AFTER INSERT ON public.lead_email_replies FOR EACH ROW EXECUTE FUNCTION public.stop_funding_sequence_reply();
CREATE OR REPLACE FUNCTION public.claim_funding_sequence() RETURNS SETOF public.funding_sequence_runs LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
UPDATE public.funding_sequence_runs SET state='unresolved',last_error='Interrupted send; review Gmail before retrying',updated_at=now() WHERE state='sending' AND claimed_at<now()-interval '15 minutes';
UPDATE public.funding_sequence_runs r SET state='stopped',last_error='Customer replied',updated_at=now() WHERE state='pending' AND EXISTS(SELECT 1 FROM public.lead_email_replies p WHERE p.lead_id=r.lead_id AND p.kind='funding' AND p.received_at>=r.started_at);
IF NOT EXISTS(SELECT 1 FROM public.funding_sequence_settings WHERE id=1 AND enabled) THEN RETURN; END IF;
RETURN QUERY UPDATE public.funding_sequence_runs SET state='sending',claimed_at=now(),updated_at=now() WHERE id IN(SELECT id FROM public.funding_sequence_runs WHERE state='pending' AND due_at<=now() ORDER BY due_at FOR UPDATE SKIP LOCKED LIMIT 5) RETURNING *;
END $$;
REVOKE ALL ON FUNCTION public.claim_funding_sequence() FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.claim_funding_sequence() TO service_role;