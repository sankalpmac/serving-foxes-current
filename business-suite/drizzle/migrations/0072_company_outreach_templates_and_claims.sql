ALTER TABLE public.email_templates ADD COLUMN outreach_scope text NOT NULL DEFAULT 'leads' CHECK(outreach_scope IN ('leads','new_companies'));
CREATE OR REPLACE FUNCTION public.guard_company_template_edit() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN IF (TG_OP<>'INSERT' AND OLD.outreach_scope='new_companies') OR (TG_OP<>'DELETE' AND NEW.outreach_scope='new_companies') THEN IF auth.role()<>'service_role' AND NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Company templates are read-only'; END IF; END IF; IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW; END $$;
CREATE TRIGGER email_templates_company_control BEFORE INSERT OR UPDATE OR DELETE ON public.email_templates FOR EACH ROW EXECUTE FUNCTION public.guard_company_template_edit();
CREATE TABLE public.company_outreach_settings(id integer PRIMARY KEY CHECK(id=1),whatsapp_name text NOT NULL DEFAULT '',whatsapp_language text NOT NULL DEFAULT 'en_GB',whatsapp_parameters jsonb NOT NULL DEFAULT '[]');
GRANT SELECT,INSERT,UPDATE ON public.company_outreach_settings TO authenticated;GRANT ALL ON public.company_outreach_settings TO service_role;
ALTER TABLE public.company_outreach_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY company_settings_read ON public.company_outreach_settings FOR SELECT TO authenticated USING(public.is_approved(auth.uid()));
CREATE POLICY company_settings_admin ON public.company_outreach_settings FOR ALL TO authenticated USING(public.is_approved(auth.uid()) AND public.has_role(auth.uid(),'admin')) WITH CHECK(public.is_approved(auth.uid()) AND public.has_role(auth.uid(),'admin'));
CREATE OR REPLACE FUNCTION public.claim_company_lead(p_lead uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 IF NOT coalesce(public.is_approved(auth.uid()),false) THEN RAISE EXCEPTION 'Approved access required'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.new_companies WHERE lead_id=p_lead) THEN RAISE EXCEPTION 'Company prospect not found'; END IF;
 UPDATE public.leads SET assigned_to=auth.uid(),assigned_at=now() WHERE id=p_lead AND assigned_to IS NULL;
 IF NOT EXISTS(SELECT 1 FROM public.leads WHERE id=p_lead AND assigned_to=auth.uid()) AND NOT public.is_manager(auth.uid()) THEN RAISE EXCEPTION 'This prospect is already with another member'; END IF;
 RETURN p_lead; END $$;
REVOKE ALL ON FUNCTION public.claim_company_lead(uuid) FROM PUBLIC,anon;GRANT EXECUTE ON FUNCTION public.claim_company_lead(uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.count_followup_attempt() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 IF TG_TABLE_NAME='whatsapp_messages' THEN
  IF NEW.direction<>'outbound' OR NEW.provider_id IS NULL OR NEW.state NOT IN ('accepted','sent','delivered','read') THEN RETURN NEW; END IF;
  IF TG_OP='UPDATE' AND OLD.provider_id IS NOT NULL THEN RETURN NEW; END IF;
 END IF;
 UPDATE public.leads SET follow_up_attempts=least(follow_up_attempts+1,13) WHERE id=NEW.lead_id AND follow_up_at IS NOT NULL;
 RETURN NEW; END $$;
CREATE TRIGGER whatsapp_saved_id_followup_attempt AFTER UPDATE OF provider_id ON public.whatsapp_messages FOR EACH ROW EXECUTE FUNCTION public.count_followup_attempt();