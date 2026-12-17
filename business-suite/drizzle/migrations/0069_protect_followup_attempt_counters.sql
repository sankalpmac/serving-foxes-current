CREATE OR REPLACE FUNCTION public.retain_followup_cycle() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF auth.role()='authenticated' AND pg_trigger_depth()=1 THEN
  NEW.follow_up_attempts:=OLD.follow_up_attempts;
  IF OLD.follow_up_at IS NOT NULL THEN NEW.follow_up_cycle_started_at:=OLD.follow_up_cycle_started_at; END IF;
 END IF;
 IF OLD.follow_up_at IS NOT NULL THEN
  IF NEW.last_call_outcome IS DISTINCT FROM OLD.last_call_outcome OR NEW.follow_up_attempts>=13 THEN
   NEW.follow_up_at:=NULL; NEW.follow_up_note:=NULL;
  ELSIF NEW.follow_up_at IS NULL THEN
   NEW.follow_up_at:=OLD.follow_up_at; NEW.follow_up_note:=OLD.follow_up_note;
  END IF;
 ELSIF NEW.follow_up_at IS NOT NULL THEN
  IF OLD.follow_up_attempts>=13 AND NEW.last_call_outcome IS NOT DISTINCT FROM OLD.last_call_outcome THEN
   NEW.follow_up_at:=NULL; NEW.follow_up_note:=NULL;
  ELSE
   NEW.follow_up_attempts:=0; NEW.follow_up_cycle_started_at:=now();
  END IF;
 END IF;
 RETURN NEW;
END $$;