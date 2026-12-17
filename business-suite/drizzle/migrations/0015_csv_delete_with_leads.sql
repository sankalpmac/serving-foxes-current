ALTER TABLE public.csv_sources ADD COLUMN IF NOT EXISTS deleting_at timestamptz;

CREATE OR REPLACE FUNCTION public.csv_delete_preview(p_source uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE r jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
  WITH t AS (
    SELECT l.id,
      EXISTS (SELECT 1 FROM csv_source_leads o WHERE o.lead_id = l.id AND o.source_id <> p_source) AS shared,
      ((l.follow_up_at IS NOT NULL AND l.follow_up_at > now()) OR l.last_call_outcome IN ('interested','callback')) AS protected,
      l.assigned_to IS NOT NULL AS assigned
    FROM csv_source_leads sl JOIN leads l ON l.id = sl.lead_id WHERE sl.source_id = p_source
  )
  SELECT jsonb_build_object(
    'total', count(*),
    'shared', count(*) FILTER (WHERE shared),
    'protected', count(*) FILTER (WHERE protected AND NOT shared),
    'to_delete', count(*) FILTER (WHERE NOT shared AND NOT protected),
    'assigned', count(*) FILTER (WHERE NOT shared AND NOT protected AND assigned)
  ) INTO r FROM t;
  RETURN r;
END $$;

CREATE OR REPLACE FUNCTION public.csv_delete_begin(p_source uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
  UPDATE csv_sources SET deleting_at = coalesce(deleting_at, now()) WHERE id = p_source;
END $$;

-- Deletes one batch. Returns {deleted, remaining, done}.
CREATE OR REPLACE FUNCTION public.csv_delete_step(p_source uuid, p_batch integer DEFAULT 500)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer := 0; rem bigint; left_tags bigint;
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF NOT EXISTS (SELECT 1 FROM csv_sources WHERE id = p_source AND deleting_at IS NOT NULL) THEN
    RETURN jsonb_build_object('deleted',0,'remaining',0,'done',true);
  END IF;
  WITH pick AS (
    SELECT l.id FROM csv_source_leads sl JOIN leads l ON l.id = sl.lead_id
    WHERE sl.source_id = p_source
      AND NOT EXISTS (SELECT 1 FROM csv_source_leads o WHERE o.lead_id = l.id AND o.source_id <> p_source)
      AND NOT (l.follow_up_at IS NOT NULL AND l.follow_up_at > now())
      AND coalesce(l.last_call_outcome,'') NOT IN ('interested','callback')
    LIMIT greatest(1, least(p_batch, 2000))
  ), del AS (DELETE FROM leads WHERE id IN (SELECT id FROM pick) RETURNING 1)
  SELECT count(*) INTO n FROM del;

  SELECT count(*) INTO rem FROM csv_source_leads sl JOIN leads l ON l.id = sl.lead_id
    WHERE sl.source_id = p_source
      AND NOT EXISTS (SELECT 1 FROM csv_source_leads o WHERE o.lead_id = l.id AND o.source_id <> p_source)
      AND NOT (l.follow_up_at IS NOT NULL AND l.follow_up_at > now())
      AND coalesce(l.last_call_outcome,'') NOT IN ('interested','callback');

  IF rem = 0 THEN
    -- shared leads just lose this tag
    DELETE FROM csv_source_leads sl WHERE sl.source_id = p_source
      AND EXISTS (SELECT 1 FROM csv_source_leads o WHERE o.lead_id = sl.lead_id AND o.source_id <> p_source);
    SELECT count(*) INTO left_tags FROM csv_source_leads WHERE source_id = p_source;
    IF left_tags = 0 THEN
      DELETE FROM csv_sources WHERE id = p_source;
    ELSE
      UPDATE csv_sources SET deleting_at = NULL WHERE id = p_source; -- protected leads keep the CSV visible
    END IF;
    RETURN jsonb_build_object('deleted',n,'remaining',0,'done',true,'kept',left_tags);
  END IF;
  RETURN jsonb_build_object('deleted',n,'remaining',rem,'done',false);
END $$;

REVOKE ALL ON FUNCTION public.csv_delete_preview(uuid), public.csv_delete_begin(uuid), public.csv_delete_step(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.csv_delete_preview(uuid), public.csv_delete_begin(uuid), public.csv_delete_step(uuid, integer) TO authenticated;