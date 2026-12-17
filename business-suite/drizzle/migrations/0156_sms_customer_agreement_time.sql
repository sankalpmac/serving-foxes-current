ALTER TABLE public.sms_sequence_runs ADD COLUMN IF NOT EXISTS consent_agreed_at timestamptz;
COMMENT ON COLUMN public.sms_sequence_runs.consent_agreed_at IS 'Customer agreement time entered by the recorder; consent_at remains the database recording time. Historical unknown agreement times remain NULL.';
CREATE OR REPLACE FUNCTION public.follow_up_lead_sms_consent_timed(p_lead uuid, p_note text, p_agreed_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE r public.sms_sequence_runs; who text;
BEGIN
 IF auth.uid() IS NULL OR NOT coalesce(public.is_approved(auth.uid()),false) THEN RAISE EXCEPTION 'Sign in with an approved account to record consent.'; END IF;
 IF p_agreed_at IS NULL OR NOT isfinite(p_agreed_at) OR p_agreed_at>clock_timestamp() THEN RAISE EXCEPTION 'Enter when the customer agreed, not a future time.'; END IF;
 PERFORM public.follow_up_lead_sms_consent(p_lead,p_note);
 UPDATE public.sms_sequence_runs SET consent_agreed_at=p_agreed_at WHERE lead_id=p_lead RETURNING * INTO r;
 IF r.id IS NULL THEN RAISE EXCEPTION 'Consent record could not be saved.'; END IF;
 SELECT full_name INTO who FROM public.profiles WHERE id=auth.uid();
 INSERT INTO public.lead_events(lead_id,actor_id,actor_name,type,detail) VALUES(p_lead,auth.uid(),who,'sms_consent_agreement','Customer agreed at '||to_char(p_agreed_at AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS')||' UTC: '||p_note);
 RETURN jsonb_build_object('agreed_at',r.consent_agreed_at,'recorded_at',r.consent_at,'note',r.consent_note);
END;
$$;
REVOKE ALL ON FUNCTION public.follow_up_lead_sms_consent_timed(uuid,text,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.follow_up_lead_sms_consent_timed(uuid,text,timestamptz) TO authenticated;