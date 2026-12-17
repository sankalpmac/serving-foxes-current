ALTER TABLE public.leads ADD COLUMN contact_stopped_at timestamptz, ADD COLUMN contact_stop_channel text, ADD COLUMN contact_stop_reason text, ADD COLUMN contact_review_at timestamptz;
CREATE INDEX leads_contact_review ON public.leads(contact_review_at,id) WHERE contact_stopped_at IS NOT NULL;
CREATE FUNCTION public.lead_contact_open(p_lead uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT EXISTS(SELECT 1 FROM public.leads WHERE id=p_lead AND contact_stopped_at IS NULL) $$;
REVOKE ALL ON FUNCTION public.lead_contact_open(uuid) FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.lead_contact_open(uuid) TO authenticated,service_role;
CREATE FUNCTION public.explicit_contact_opt_out(p_text text) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=public AS $$ SELECT coalesce(split_part(split_part(p_text,E'\nOn ',1),E'\n>',1),'') ~* '(^[[:space:]]*(stop|unsubscribe|opt[ -]?out)[[:space:].!]*$|\m(unsubscribe me|remove me from (your|the) (list|mailing list)|do not contact me|don''t contact me|stop (contacting|calling|texting|messaging|emailing) me|please unsubscribe|no further contact)\M)' $$;
CREATE FUNCTION public.guard_contact_stop_fields() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN IF auth.role() IS DISTINCT FROM 'service_role' AND current_setting('app.contact_stop_write',true) IS DISTINCT FROM 'yes' AND (NEW.contact_stopped_at IS DISTINCT FROM OLD.contact_stopped_at OR NEW.contact_stop_channel IS DISTINCT FROM OLD.contact_stop_channel OR NEW.contact_stop_reason IS DISTINCT FROM OLD.contact_stop_reason OR NEW.contact_review_at IS DISTINCT FROM OLD.contact_review_at) THEN RAISE EXCEPTION 'Use the contact preference action'; END IF; RETURN NEW; END $$;
CREATE TRIGGER leads_contact_stop_guard BEFORE UPDATE ON public.leads FOR EACH ROW EXECUTE FUNCTION public.guard_contact_stop_fields();
CREATE FUNCTION public.record_contact_opt_out(p_lead uuid,p_channel text,p_reason text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' AND NOT (public.is_approved(auth.uid()) AND (public.is_manager(auth.uid()) OR EXISTS(SELECT 1 FROM public.leads WHERE id=p_lead AND assigned_to=auth.uid()))) THEN RAISE EXCEPTION 'Not allowed'; END IF;
 IF p_channel NOT IN ('call','sms','whatsapp','email') OR length(trim(coalesce(p_reason,'')))<3 THEN RAISE EXCEPTION 'Record the customer request'; END IF;
 PERFORM set_config('app.contact_stop_write','yes',true);
 UPDATE public.leads SET contact_stopped_at=coalesce(contact_stopped_at,now()),contact_stop_channel=coalesce(contact_stop_channel,p_channel),contact_stop_reason=coalesce(contact_stop_reason,left(p_reason,2000)),contact_review_at=coalesce(contact_review_at,now()+interval '1 month') WHERE id=p_lead;
 UPDATE public.funding_sequence_runs SET state='stopped',last_error='Customer opted out',updated_at=now() WHERE lead_id=p_lead AND state NOT IN ('completed','stopped');
 UPDATE public.whatsapp_sequence_runs SET state='stopped',last_error='Customer opted out',updated_at=now() WHERE lead_id=p_lead AND state NOT IN ('completed','stopped');
 INSERT INTO public.lead_events(lead_id,type,detail,actor_id,actor_name) VALUES(p_lead,'contact_opt_out',p_channel||' · '||left(p_reason,2000),auth.uid(),'Contact preferences');
 PERFORM set_config('app.contact_stop_write','no',true);
 END $$;
REVOKE ALL ON FUNCTION public.record_contact_opt_out(uuid,text,text) FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.record_contact_opt_out(uuid,text,text) TO authenticated,service_role;
CREATE FUNCTION public.contact_review_action(p_lead uuid,p_renewed boolean,p_evidence text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 IF NOT public.is_approved(auth.uid()) OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Admin only'; END IF;
 IF length(trim(coalesce(p_evidence,'')))<10 THEN RAISE EXCEPTION 'Record review notes or evidence of renewed customer consent'; END IF;
 PERFORM set_config('app.contact_stop_write','yes',true);
 IF p_renewed THEN UPDATE public.leads SET contact_stopped_at=NULL,contact_stop_channel=NULL,contact_stop_reason=NULL,contact_review_at=NULL WHERE id=p_lead AND contact_stopped_at IS NOT NULL;
 ELSE UPDATE public.leads SET contact_review_at=now()+interval '1 month' WHERE id=p_lead AND contact_stopped_at IS NOT NULL; END IF;
 INSERT INTO public.lead_events(lead_id,type,detail,actor_id,actor_name) VALUES(p_lead,CASE WHEN p_renewed THEN 'customer_consent_renewed' ELSE 'contact_monthly_review' END,left(p_evidence,2000),auth.uid(),'Admin');
 PERFORM set_config('app.contact_stop_write','no',true);
 END $$;
REVOKE ALL ON FUNCTION public.contact_review_action(uuid,boolean,text) FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.contact_review_action(uuid,boolean,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.can_email_lead(_lead_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT auth.uid() IS NOT NULL AND public.is_approved(auth.uid()) AND public.lead_contact_open(_lead_id) AND (public.is_manager(auth.uid()) OR EXISTS(SELECT 1 FROM public.leads l WHERE l.id=_lead_id AND l.assigned_to=auth.uid())) $$;
CREATE POLICY contact_stop_visibility ON public.leads AS RESTRICTIVE FOR ALL TO authenticated USING(contact_stopped_at IS NULL OR public.has_role(auth.uid(),'admin')) WITH CHECK(contact_stopped_at IS NULL OR public.has_role(auth.uid(),'admin'));
CREATE POLICY contact_stop_company_visibility ON public.new_companies AS RESTRICTIVE FOR SELECT TO authenticated USING(lead_id IS NULL OR public.lead_contact_open(lead_id) OR public.has_role(auth.uid(),'admin'));
DO $$ DECLARE t text; BEGIN FOREACH t IN ARRAY ARRAY['lead_events','call_logs','lead_emails','lead_email_replies','lemlist_replies','lemlist_sent','whatsapp_messages','funding_sequence_runs','whatsapp_sequence_runs'] LOOP EXECUTE format('CREATE POLICY contact_stop_history_visibility ON public.%I AS RESTRICTIVE FOR SELECT TO authenticated USING(public.lead_contact_open(lead_id) OR public.has_role(auth.uid(),''admin''))',t); END LOOP; END $$;
CREATE FUNCTION public.detect_recorded_opt_out() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE body text; channel text; target uuid; BEGIN
 target:=NEW.lead_id;
 IF TG_TABLE_NAME='whatsapp_messages' THEN IF NEW.direction<>'inbound' THEN RETURN NEW; END IF; body:=NEW.body;channel:='whatsapp';
 ELSIF TG_TABLE_NAME='call_logs' THEN body:=NEW.notes;channel:='call';
 ELSE body:=coalesce(nullif(NEW.body,''),NEW.snippet);channel:='email'; END IF;
 IF public.explicit_contact_opt_out(body) THEN
 IF target IS NOT NULL THEN PERFORM public.record_contact_opt_out(target,channel,body);
 ELSIF TG_TABLE_NAME='whatsapp_messages' THEN FOR target IN SELECT id FROM public.leads WHERE regexp_replace(phone,'[^0-9]','','g')=regexp_replace(NEW.phone,'[^0-9]','','g') LOOP PERFORM public.record_contact_opt_out(target,channel,body); END LOOP; END IF;
 END IF; RETURN NEW; END $$;
CREATE TRIGGER whatsapp_detect_opt_out AFTER INSERT ON public.whatsapp_messages FOR EACH ROW EXECUTE FUNCTION public.detect_recorded_opt_out();
CREATE TRIGGER email_detect_opt_out AFTER INSERT ON public.lead_email_replies FOR EACH ROW EXECUTE FUNCTION public.detect_recorded_opt_out();
CREATE TRIGGER lemlist_detect_opt_out AFTER INSERT ON public.lemlist_replies FOR EACH ROW EXECUTE FUNCTION public.detect_recorded_opt_out();
CREATE TRIGGER call_detect_opt_out AFTER INSERT ON public.call_logs FOR EACH ROW EXECUTE FUNCTION public.detect_recorded_opt_out();
ALTER FUNCTION public.member_performance(uuid,text) SECURITY INVOKER;
ALTER FUNCTION public.followups_done_by(uuid) SECURITY INVOKER;
ALTER FUNCTION public.member_followup_leads(uuid,text,text,integer) SECURITY INVOKER;
DO $$ DECLARE r record; BEGIN FOR r IN SELECT p.oid::regprocedure signature FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN ('performance_followup_page','performance_interested_page','marketing_analytics','marketing_analytics_period','lead_filter_options','csv_source_analytics','duplicate_group_leads','duplicate_phone_groups') LOOP EXECUTE 'ALTER FUNCTION '||r.signature||' SECURITY INVOKER'; END LOOP; END $$;