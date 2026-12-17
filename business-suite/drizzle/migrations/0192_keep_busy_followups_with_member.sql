CREATE OR REPLACE FUNCTION public.recycle_no_answer_leads(p_include_recycled boolean DEFAULT false)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE members uuid[]; r record; pick uuid; i integer:=0; n integer:=0; k integer;
BEGIN
 SELECT array_agg(p.id ORDER BY p.id) INTO members FROM public.profiles p
  WHERE p.status='approved' AND EXISTS(SELECT 1 FROM public.user_roles u WHERE u.user_id=p.id AND u.role='member')
   AND NOT EXISTS(SELECT 1 FROM public.user_roles u WHERE u.user_id=p.id AND u.role IN ('admin','super_admin','hr_consultant'));
 IF coalesce(array_length(members,1),0)<2 THEN RETURN 0; END IF;
 k:=array_length(members,1); PERFORM set_config('app.follow_up_override','on',true);
 FOR r IN SELECT l.id,l.assigned_to FROM public.leads l
  WHERE l.parser_archived_at IS NULL AND l.assigned_to IS NOT NULL AND l.contact_stopped_at IS NULL
   AND coalesce(l.last_called_at,l.updated_at) < now()-interval '7 days'
   AND l.follow_up_at IS NULL
   AND (lower(replace(coalesce(l.last_call_outcome,''),'_',' '))='no answer'
     OR (p_include_recycled AND l.last_call_outcome IS NULL AND l.call_status='assigned'
         AND (SELECT lower(c.outcome) FROM public.call_logs c WHERE c.lead_id=l.id ORDER BY c.created_at DESC LIMIT 1)='no answer'))
  ORDER BY l.id
 LOOP
  pick:=members[(i % k)+1]; i:=i+1;
  IF pick=r.assigned_to THEN pick:=members[(i % k)+1]; i:=i+1; END IF;
  UPDATE public.leads SET assigned_to=pick,call_status='assigned',follow_up_at=NULL WHERE id=r.id;
  n:=n+1;
 END LOOP;
 RETURN n; END $function$;