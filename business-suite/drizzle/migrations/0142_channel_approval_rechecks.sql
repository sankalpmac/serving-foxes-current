CREATE OR REPLACE FUNCTION public.lead_call_remaining(p_lead uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT EXISTS(SELECT 1 FROM public.leads l WHERE l.id=p_lead AND l.contact_stopped_at IS NULL AND replace(lower(coalesce(l.last_call_outcome,'')),' ','_') NOT IN ('won','not_interested','wrong_number','declined','no') AND public.prospect_call_count(l.id)<coalesce(l.call_approved_limit,13)); $$;
CREATE OR REPLACE FUNCTION public.lead_call_allowed(p_lead uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT (auth.role()='service_role' OR (public.is_approved(auth.uid()) AND EXISTS(SELECT 1 FROM public.leads l WHERE l.id=p_lead AND (l.assigned_to=auth.uid() OR public.is_manager(auth.uid()))))) AND public.lead_call_remaining(p_lead); $$;
DO $$ DECLARE d text;BEGIN
 SELECT pg_get_functiondef('public.approve_one_prospect_call(uuid,text)'::regprocedure) INTO d;
 IF position('PERFORM set_config(''app.channel_safety_write'',''no'',true);' IN d)=0 THEN RAISE EXCEPTION 'Approval definition changed';END IF;
 d:=replace(d,'PERFORM set_config(''app.channel_safety_write'',''no'',true);','PERFORM set_config(''app.channel_safety_write'',''no'',true);UPDATE public.leads SET follow_up_at=public.follow_up_window(now()),follow_up_note=''Approved additional call'' WHERE id=p_lead;');EXECUTE d;
 SELECT pg_get_functiondef('public.follow_up_claim(uuid,text,uuid,text,text,boolean)'::regprocedure) INTO d;
 IF position('IF e.agent_id IS DISTINCT FROM' IN d)=0 THEN RAISE EXCEPTION 'Claim definition changed';END IF;
 d:=replace(d,'IF e.agent_id IS DISTINCT FROM','IF t.channel=''email'' AND NOT public.lead_email_follow_up_open(t.lead_id) THEN RETURN false;END IF;IF e.agent_id IS DISTINCT FROM');EXECUTE d;
 SELECT pg_get_functiondef('public.agent_prospect_tracks(uuid,text,integer,public.follow_up_direction)'::regprocedure) INTO d;
 d:=replace(d,'AND follow_up_attempts<13','');EXECUTE d;
END $$;