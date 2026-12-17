ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS lemlist_review text;
ALTER TABLE public.leads ADD CONSTRAINT leads_lemlist_review_check CHECK (lemlist_review IS NULL OR lemlist_review IN ('positive', 'negative'));
CREATE INDEX IF NOT EXISTS leads_lemlist_review_idx ON public.leads (lemlist_review, created_at DESC, id) WHERE lemlist_review IS NOT NULL;
CREATE OR REPLACE FUNCTION public.guard_lemlist_review() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE actor text;
BEGIN
 IF NEW.lemlist_review IS NOT DISTINCT FROM OLD.lemlist_review THEN RETURN NEW; END IF;
 IF NOT public.is_approved(auth.uid()) OR NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Only admins can review lemlist leads'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.csv_source_leads t JOIN public.csv_sources s ON s.id=t.source_id WHERE t.lead_id=NEW.id AND lower(btrim(s.label))='lemlist') THEN RAISE EXCEPTION 'This lead is not in the lemlist CSV'; END IF;
 SELECT coalesce(full_name,email) INTO actor FROM public.profiles WHERE id=auth.uid();
 INSERT INTO public.lead_events(lead_id,actor_id,actor_name,type,detail) VALUES(NEW.id,auth.uid(),actor,'lemlist_review', 'lemlist review: ' || coalesce(NEW.lemlist_review,'unreviewed'));
 RETURN NEW;
END; $$;
CREATE TRIGGER leads_guard_lemlist_review BEFORE UPDATE OF lemlist_review ON public.leads FOR EACH ROW EXECUTE FUNCTION public.guard_lemlist_review();
CREATE OR REPLACE FUNCTION public.review_lemlist_leads(p_ids uuid[], p_review text) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_approved(auth.uid()) OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Only admins can review lemlist leads'; END IF;
 IF p_review IS NOT NULL AND p_review NOT IN ('positive','negative') THEN RAISE EXCEPTION 'Invalid review'; END IF;
 IF cardinality(p_ids) > 1000 THEN RAISE EXCEPTION 'Review at most 1000 leads per batch'; END IF;
 UPDATE public.leads l SET lemlist_review=p_review WHERE l.id=ANY(p_ids) AND l.lemlist_review IS DISTINCT FROM p_review AND EXISTS (SELECT 1 FROM public.csv_source_leads t JOIN public.csv_sources s ON s.id=t.source_id WHERE t.lead_id=l.id AND lower(btrim(s.label))='lemlist');
 GET DIAGNOSTICS n=ROW_COUNT;
 RETURN n;
END; $$;
REVOKE ALL ON FUNCTION public.review_lemlist_leads(uuid[],text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_lemlist_leads(uuid[],text) TO authenticated;
DO $migration$
DECLARE definition text;
BEGIN
 SELECT pg_get_functiondef('public.search_leads(jsonb,integer,integer)'::regprocedure) INTO definition;
 definition := replace(definition, '  v := coalesce(p_filters->>''contact'',''all'');', $filter$
  v := coalesce(p_filters->>'lemlist_review','all');
  IF v = 'unreviewed' THEN w := w || ' AND l.lemlist_review IS NULL';
  ELSIF v IN ('positive','negative') THEN w := w || format(' AND l.lemlist_review = %L', v); END IF;
  v := coalesce(p_filters->>'contact','all');$filter$);
 IF definition NOT LIKE '%p_filters->>''lemlist_review''%' THEN RAISE EXCEPTION 'Search function review filter was not installed'; END IF;
 EXECUTE definition;
END; $migration$;