CREATE POLICY parser_archive_csv_hidden ON public.csv_source_leads AS RESTRICTIVE FOR SELECT TO authenticated USING (EXISTS(SELECT 1 FROM public.leads l WHERE l.id=lead_id));
CREATE POLICY parser_archive_email_list_hidden ON public.email_list_members AS RESTRICTIVE FOR SELECT TO authenticated USING (EXISTS(SELECT 1 FROM public.leads l WHERE l.id=lead_id));

CREATE OR REPLACE FUNCTION public.guard_parser_archived_assignment() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF NEW.parser_archived_at IS NOT NULL AND NEW.assigned_to IS NOT NULL THEN RAISE EXCEPTION 'Failed leads cannot be assigned from the normal prospect lists'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_parser_archived_assignment() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER guard_parser_archived_assignment BEFORE INSERT OR UPDATE OF assigned_to,parser_archived_at ON public.leads FOR EACH ROW EXECUTE FUNCTION public.guard_parser_archived_assignment();

DO $$ DECLARE d text; BEGIN
 SELECT pg_get_functiondef('public.member_prospect_replies(uuid,boolean)'::regprocedure) INTO d;
 IF position('JOIN leads l ON l.id =' in d)=0 THEN RAISE EXCEPTION 'Unexpected reply list definition'; END IF;
 d:=replace(d,'JOIN leads l ON l.id =','JOIN leads l ON l.parser_archived_at IS NULL AND l.id ='); EXECUTE d;
 SELECT pg_get_functiondef('public.recycle_no_answer_leads(boolean)'::regprocedure) INTO d;
 IF position('WHERE l.assigned_to IS NOT NULL' in d)=0 THEN RAISE EXCEPTION 'Unexpected recycling definition'; END IF;
 d:=replace(d,'WHERE l.assigned_to IS NOT NULL','WHERE l.parser_archived_at IS NULL AND l.assigned_to IS NOT NULL'); EXECUTE d;
END $$;