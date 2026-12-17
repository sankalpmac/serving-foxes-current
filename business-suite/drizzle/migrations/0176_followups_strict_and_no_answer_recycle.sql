DO $$ DECLARE f text; d text; BEGIN
 FOREACH f IN ARRAY ARRAY['agent_prospect_schedule','agent_prospect_tracks','member_follow_up_reminders','performance_followup_page','performance_followup_summary'] LOOP
  SELECT pg_get_functiondef(p.oid) INTO d FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname=f;
  d := replace(d,'NOT public.prospect_conversation_closed(l.last_call_outcome)','public.prospect_followup_eligible(l.last_call_outcome,0,true)');
  EXECUTE d;
 END LOOP; END $$;

CREATE OR REPLACE FUNCTION public.recycle_no_answer_leads() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n integer; BEGIN
 UPDATE public.leads SET last_call_outcome=NULL, call_status='assigned'
 WHERE assigned_to IS NOT NULL AND lower(replace(coalesce(last_call_outcome,''),'_',' '))='no answer'
   AND coalesce(last_called_at, updated_at) < now()-interval '7 days' AND contact_stopped_at IS NULL;
 GET DIAGNOSTICS n=ROW_COUNT; RETURN n; END $$;
REVOKE ALL ON FUNCTION public.recycle_no_answer_leads() FROM public, anon, authenticated;
SELECT cron.schedule('recycle-no-answer-leads','15 3 * * *','SELECT public.recycle_no_answer_leads()');