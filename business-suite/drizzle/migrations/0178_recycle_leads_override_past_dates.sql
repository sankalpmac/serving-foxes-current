DO $$ DECLARE d text; BEGIN
 d:=pg_get_functiondef('public.recycle_no_answer_leads(boolean)'::regprocedure);
 d:=replace(d,'k:=array_length(members,1);','k:=array_length(members,1); PERFORM set_config(''app.follow_up_override'',''on'',true);');
 EXECUTE d; END $$;