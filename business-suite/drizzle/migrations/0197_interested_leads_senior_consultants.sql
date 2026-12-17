CREATE OR REPLACE FUNCTION public.can_view_interested_leads()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT coalesce(public.is_approved(auth.uid()),false) AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'senior_consultant') OR EXISTS (SELECT 1 FROM public.interested_leads_access WHERE user_id=auth.uid())); $function$;