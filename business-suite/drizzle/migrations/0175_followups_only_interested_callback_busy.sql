CREATE OR REPLACE FUNCTION public.prospect_followup_eligible(p_outcome text, p_attempts integer, p_contact_open boolean)
 RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path TO 'public'
AS $function$ SELECT coalesce(p_contact_open AND replace(lower(btrim(p_outcome)),'_',' ') IN ('interested','callback','call back','busy') AND NOT public.prospect_conversation_closed(p_outcome),false) $function$;