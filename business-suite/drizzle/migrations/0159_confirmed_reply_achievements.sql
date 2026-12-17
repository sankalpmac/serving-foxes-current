CREATE TABLE public.achievement_confirmations (lead_id uuid PRIMARY KEY REFERENCES public.leads(id) ON DELETE CASCADE,user_id uuid NOT NULL REFERENCES public.profiles(id),channel text NOT NULL CHECK(channel IN ('whatsapp','email','sms')),message_id uuid NOT NULL,confirmed_at timestamptz NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(channel,message_id));
GRANT SELECT ON public.achievement_confirmations TO authenticated;
GRANT ALL ON public.achievement_confirmations TO service_role;
ALTER TABLE public.achievement_confirmations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Managers inspect confirmation evidence" ON public.achievement_confirmations FOR SELECT TO authenticated USING(public.is_approved(auth.uid()) AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'hr_consultant')));
CREATE INDEX achievement_confirmations_member_time ON public.achievement_confirmations(user_id,confirmed_at);
CREATE OR REPLACE FUNCTION public.achievement_confirmation_text(p_body text) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path=public AS $$
DECLARE body text:=lower(coalesce(p_body,''));
BEGIN
 body:=split_part(body,E'\n>',1);
 body:=regexp_replace(body,E'\non [^\n]+wrote:.*$','','is');
 body:=split_part(body,E'\n-----original message-----',1);
 body:=btrim(regexp_replace(body,'<[^>]*>',' ','g'));
 IF body='' OR body ~ '\m(no|not|never|stop|unsubscribe|cancel|decline|declined|cannot|cant)\M' OR body LIKE '%don''t%' OR body LIKE '%do not%' THEN RETURN false; END IF;
 RETURN body ~ '^\s*(i |we |yes[ ,.!]*|please )?(confirm|confirmed|go ahead|proceed|start (my |our |the )?application|agree to proceed)\M' OR body ~ '\m(i|we) (confirm|agree|consent|authorise|authorize) (to |that |you |the |my |our )';
END $$;
REVOKE ALL ON FUNCTION public.achievement_confirmation_text(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.achievement_confirmation_text(text) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.capture_achievement_confirmation() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE member_id uuid;reply_at timestamptz;reply_channel text;
BEGIN
 IF TG_TABLE_NAME='lead_email_replies' THEN
  IF coalesce(NEW.classification,'') IN ('negative','ignore') THEN RETURN NEW; END IF;
  reply_at:=NEW.received_at;reply_channel:='email';
 ELSE
  IF NEW.direction<>'inbound' THEN RETURN NEW; END IF;
  reply_at:=NEW.occurred_at;reply_channel:=CASE WHEN TG_TABLE_NAME='sms_messages' THEN 'sms' ELSE 'whatsapp' END;
 END IF;
 IF NEW.lead_id IS NULL OR reply_at IS NULL OR NOT public.achievement_confirmation_text(NEW.body) THEN RETURN NEW; END IF;
 SELECT assigned_to INTO member_id FROM public.leads WHERE id=NEW.lead_id;
 IF member_id IS NULL THEN RETURN NEW; END IF;
 INSERT INTO public.achievement_confirmations(lead_id,user_id,channel,message_id,confirmed_at) VALUES(NEW.lead_id,member_id,reply_channel,NEW.id,reply_at) ON CONFLICT DO NOTHING;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.capture_achievement_confirmation() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER achievement_whatsapp_reply AFTER INSERT OR UPDATE OF body,lead_id ON public.whatsapp_messages FOR EACH ROW EXECUTE FUNCTION public.capture_achievement_confirmation();
CREATE TRIGGER achievement_sms_reply AFTER INSERT OR UPDATE OF body,lead_id ON public.sms_messages FOR EACH ROW EXECUTE FUNCTION public.capture_achievement_confirmation();
CREATE TRIGGER achievement_email_reply AFTER INSERT OR UPDATE OF body,lead_id,classification ON public.lead_email_replies FOR EACH ROW EXECUTE FUNCTION public.capture_achievement_confirmation();
CREATE OR REPLACE FUNCTION public.weekly_achievements(p_user uuid,p_from date,p_to date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE private_counts boolean;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_approved(auth.uid()) OR (p_user IS DISTINCT FROM auth.uid() AND NOT public.can_view_team(auth.uid())) THEN RAISE EXCEPTION 'Not permitted'; END IF;
 IF p_user IS NULL OR p_from IS NULL OR p_to IS NULL OR p_to<p_from OR p_to-p_from>27 THEN RAISE EXCEPTION 'Choose up to four weeks of dates'; END IF;
 private_counts:=public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'hr_consultant');
 RETURN (WITH confirmed AS (SELECT (confirmed_at AT TIME ZONE 'Europe/London')::date AS result_day,count(*) AS total FROM public.achievement_confirmations WHERE user_id=p_user AND confirmed_at>=(p_from::timestamp AT TIME ZONE 'Europe/London') AND confirmed_at<((p_to+1)::timestamp AT TIME ZONE 'Europe/London') GROUP BY 1), interested AS (SELECT (created_at AT TIME ZONE 'Europe/London')::date AS result_day,count(DISTINCT lead_id) AS total FROM public.call_logs WHERE caller_id=p_user AND lower(outcome)='interested' AND created_at>=(p_from::timestamp AT TIME ZONE 'Europe/London') AND created_at<((p_to+1)::timestamp AT TIME ZONE 'Europe/London') GROUP BY 1)
 SELECT coalesce(jsonb_agg(jsonb_build_object('day',d.result_day::date,'recorded',true,'confirmed_full',coalesce(c.total,0)>=2) || CASE WHEN private_counts THEN jsonb_build_object('interested',coalesce(i.total,0),'confirmed',coalesce(c.total,0),'onboarding',coalesce(a.onboarding,0),'interested_target',5,'confirmed_target',2,'onboarding_target',1) ELSE '{}'::jsonb END ORDER BY d.result_day),'[]'::jsonb) FROM generate_series(p_from::timestamp,p_to::timestamp,interval '1 day') d(result_day) LEFT JOIN public.daily_achievements a ON a.user_id=p_user AND a.day=d.result_day::date LEFT JOIN confirmed c ON c.result_day=d.result_day::date LEFT JOIN interested i ON i.result_day=d.result_day::date);
END $$;
COMMENT ON COLUMN public.daily_achievements.confirmed IS 'DEPRECATED: confirmed counts derive from achievement_confirmations customer replies';
COMMENT ON COLUMN public.daily_achievements.interested IS 'DEPRECATED: interested counts derive from daily distinct call_logs outcomes';