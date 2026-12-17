-- A lead with a follow-up date stays with its member until the follow-up is done.
CREATE OR REPLACE FUNCTION public.guard_follow_up_assignment()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF OLD.assigned_to IS NOT NULL
     AND OLD.follow_up_at IS NOT NULL
     AND NEW.assigned_to IS DISTINCT FROM OLD.assigned_to
     AND coalesce(current_setting('app.follow_up_override', true), '') <> 'on' THEN
    RAISE EXCEPTION 'This lead has a follow-up waiting, so it stays with its member until the follow-up is done.';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER leads_guard_follow_up_assignment
  BEFORE UPDATE OF assigned_to ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.guard_follow_up_assignment();

-- Assign, move or unassign leads. Locked leads are skipped and returned unless the Admin overrides.
CREATE OR REPLACE FUNCTION public.assign_leads(p_ids uuid[], p_member uuid, p_override boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  uid uuid := auth.uid();
  actor text;
  member_name text;
  locked uuid[];
  moved uuid[];
BEGIN
  IF uid IS NULL OR NOT public.is_manager(uid) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;
  IF p_override AND NOT public.has_role(uid, 'admin') THEN
    RAISE EXCEPTION 'Only the Admin can move leads that have a follow-up waiting.';
  END IF;
  IF p_member IS NOT NULL THEN
    SELECT coalesce(full_name, email) INTO member_name FROM public.profiles WHERE id = p_member AND status = 'approved';
    IF NOT FOUND THEN RAISE EXCEPTION 'Choose an approved member.'; END IF;
  END IF;
  SELECT coalesce(full_name, email) INTO actor FROM public.profiles WHERE id = uid;

  IF p_override THEN
    PERFORM set_config('app.follow_up_override', 'on', true);
    locked := '{}';
  ELSE
    SELECT coalesce(array_agg(id), '{}') INTO locked FROM public.leads
    WHERE id = ANY(p_ids) AND assigned_to IS NOT NULL AND follow_up_at IS NOT NULL
      AND assigned_to IS DISTINCT FROM p_member;
  END IF;

  WITH u AS (
    UPDATE public.leads
    SET assigned_to = p_member,
        assigned_at = CASE WHEN p_member IS NULL THEN NULL ELSE now() END,
        call_status = CASE WHEN p_member IS NULL THEN 'new' ELSE 'assigned' END
    WHERE id = ANY(p_ids) AND assigned_to IS DISTINCT FROM p_member AND NOT (id = ANY(locked))
    RETURNING id
  )
  SELECT coalesce(array_agg(id), '{}') INTO moved FROM u;

  INSERT INTO public.lead_events (lead_id, actor_id, actor_name, type, detail)
  SELECT m, uid, actor, CASE WHEN p_member IS NULL THEN 'unassigned' ELSE 'assigned' END, member_name
  FROM unnest(moved) m;

  IF p_override THEN
    PERFORM set_config('app.follow_up_override', '', true);
  END IF;

  RETURN jsonb_build_object('moved', cardinality(moved), 'locked', to_jsonb(locked));
END $$;
REVOKE ALL ON FUNCTION public.assign_leads(uuid[], uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assign_leads(uuid[], uuid, boolean) TO authenticated, service_role;