ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS parser_archived_at timestamptz;
CREATE INDEX IF NOT EXISTS leads_parser_archive_idx ON public.leads(parser_archived_at,id) WHERE parser_archived_at IS NOT NULL;

CREATE OR REPLACE FUNCTION public.parser_lead_protected(p_follow_up_at timestamptz,p_outcome text) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=public AS $$ SELECT p_follow_up_at IS NOT NULL OR coalesce(lower(trim(p_outcome)),'') IN ('callback','interested','busy') $$;
REVOKE ALL ON FUNCTION public.parser_lead_protected(timestamptz,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.parser_lead_protected(timestamptz,text) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.apply_lead_parser_result() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE l record; ok boolean; protected boolean;
BEGIN
 SELECT id,assigned_to,follow_up_at,last_call_outcome INTO l FROM public.leads WHERE id=NEW.lead_id FOR UPDATE;
 IF NOT FOUND THEN RETURN NEW; END IF;
 ok:=nullif(trim(NEW.phone_e164),'') IS NOT NULL AND coalesce(NEW.ch_status='Active',false);
 protected:=public.parser_lead_protected(l.follow_up_at,l.last_call_outcome);
 NEW.previous_assigned_to:=l.assigned_to;
 NEW.unassigned:=NOT ok AND NOT protected AND l.assigned_to IS NOT NULL;
 UPDATE public.leads SET phone_type=coalesce(NEW.phone_type,phone_type),ch_status=NEW.ch_status,
 ch_number=coalesce(NEW.ch_number,ch_number),parser_score=NEW.score,parser_route=NEW.route,
 parser_archived_at=CASE WHEN NOT ok AND NOT protected THEN now() ELSE parser_archived_at END,
 assigned_to=CASE WHEN NEW.unassigned THEN NULL ELSE assigned_to END WHERE id=NEW.lead_id;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.apply_lead_parser_result() FROM PUBLIC,anon,authenticated;

UPDATE public.leads l SET parser_archived_at=r.created_at
FROM public.lead_parser_results r WHERE r.lead_id=l.id AND l.parser_archived_at IS NULL
AND (nullif(trim(r.phone_e164),'') IS NULL OR r.ch_status IS DISTINCT FROM 'Active')
AND NOT public.parser_lead_protected(l.follow_up_at,l.last_call_outcome);

CREATE POLICY parser_archive_hidden ON public.leads AS RESTRICTIVE FOR SELECT TO authenticated USING (parser_archived_at IS NULL);
CREATE POLICY parser_archive_update_hidden ON public.leads AS RESTRICTIVE FOR UPDATE TO authenticated USING (parser_archived_at IS NULL) WITH CHECK (parser_archived_at IS NULL);

DO $$ DECLARE d text; BEGIN
 SELECT pg_get_functiondef('public.lead_contact_open(uuid)'::regprocedure) INTO d;
 IF position('l.id=p_lead AND' in d)=0 THEN RAISE EXCEPTION 'Unexpected contact-open definition'; END IF;
 d:=replace(d,'l.id=p_lead AND','l.id=p_lead AND l.parser_archived_at IS NULL AND'); EXECUTE d;
 SELECT pg_get_functiondef('public.search_leads(jsonb,integer,integer)'::regprocedure) INTO d;
 IF position('w text := ''TRUE''' in d)=0 THEN RAISE EXCEPTION 'Unexpected search definition'; END IF;
 d:=replace(d,'w text := ''TRUE''','w text := ''l.parser_archived_at IS NULL'''); EXECUTE d;
END $$;

CREATE OR REPLACE FUNCTION public.parser_failed_leads(p_search text DEFAULT '',p_page integer DEFAULT 0) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Admin only'; END IF;
 IF p_page<0 OR p_page>10000 OR length(coalesce(p_search,''))>200 THEN RAISE EXCEPTION 'Invalid page or search'; END IF;
 WITH filtered AS MATERIALIZED (
 SELECT l.id,l.full_name,l.company,l.email,l.phone,l.parser_archived_at,r.phone_e164,r.phone_type,r.ch_status,r.reason,r.previous_assigned_to,
 coalesce(p.full_name,p.email) AS previous_member
 FROM public.leads l JOIN public.lead_parser_results r ON r.lead_id=l.id LEFT JOIN public.profiles p ON p.id=r.previous_assigned_to
 WHERE l.parser_archived_at IS NOT NULL AND (coalesce(p_search,'')='' OR concat_ws(' ',l.full_name,l.company,l.email,l.phone) ILIKE '%'||p_search||'%')
 ), page_rows AS (SELECT * FROM filtered ORDER BY parser_archived_at DESC,id LIMIT 50 OFFSET p_page*50)
 SELECT jsonb_build_object('rows',coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM page_rows x),'[]'::jsonb),'total',(SELECT count(*) FROM filtered)) INTO result;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.parser_failed_leads(text,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.parser_failed_leads(text,integer) TO authenticated,service_role;

CREATE TABLE public.lead_parser_job (id integer PRIMARY KEY DEFAULT 1 CHECK(id=1),status text NOT NULL DEFAULT 'running',pause_reason text,updated_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.lead_parser_job TO authenticated;
GRANT ALL ON public.lead_parser_job TO service_role;
ALTER TABLE public.lead_parser_job ENABLE ROW LEVEL SECURITY;
CREATE POLICY parser_job_admin_read ON public.lead_parser_job FOR SELECT TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()),'admin')));
INSERT INTO public.lead_parser_job(id) VALUES(1);
CREATE TABLE public.lead_parser_work (lead_id uuid PRIMARY KEY REFERENCES public.leads(id) ON DELETE CASCADE,status text NOT NULL DEFAULT 'pending',lease_id uuid,lease_until timestamptz,attempts integer NOT NULL DEFAULT 0,last_error text);
GRANT ALL ON public.lead_parser_work TO service_role;
ALTER TABLE public.lead_parser_work ENABLE ROW LEVEL SECURITY;
CREATE INDEX lead_parser_work_pending_idx ON public.lead_parser_work(status,lead_id);
CREATE INDEX lead_parser_work_lease_idx ON public.lead_parser_work(lease_id,lease_until) WHERE status='processing';
INSERT INTO public.lead_parser_work(lead_id) SELECT l.id FROM public.leads l WHERE NOT EXISTS(SELECT 1 FROM public.lead_parser_results r WHERE r.lead_id=l.id);

CREATE OR REPLACE FUNCTION public.parser_claim_batch(p_lease uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE state text; result jsonb;
BEGIN
 SELECT status INTO state FROM public.lead_parser_job WHERE id=1 FOR UPDATE;
 IF state<>'running' THEN RETURN jsonb_build_object('status',state,'rows','[]'::jsonb); END IF;
 UPDATE public.lead_parser_work SET status='pending',lease_id=NULL,lease_until=NULL WHERE status='processing' AND lease_until<now();
 IF (SELECT count(DISTINCT lease_id) FROM public.lead_parser_work WHERE status='processing')>=6 THEN RETURN jsonb_build_object('status','busy','rows','[]'::jsonb); END IF;
 WITH selected AS (SELECT w.lead_id FROM public.lead_parser_work w WHERE w.status='pending' AND w.attempts<3 AND NOT EXISTS(SELECT 1 FROM public.lead_parser_results r WHERE r.lead_id=w.lead_id) ORDER BY w.lead_id LIMIT 50 FOR UPDATE SKIP LOCKED), claimed AS (
 UPDATE public.lead_parser_work w SET status='processing',lease_id=p_lease,lease_until=now()+interval '15 minutes',attempts=attempts+1 FROM selected s WHERE w.lead_id=s.lead_id RETURNING w.lead_id)
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',l.id,'name',coalesce(nullif(l.company,''),l.full_name,''),'phone',coalesce(l.phone,''),'email',coalesce(l.email,''),'website',coalesce(l.website,''))), '[]'::jsonb) INTO result FROM claimed c JOIN public.leads l ON l.id=c.lead_id;
 IF jsonb_array_length(result)=0 AND NOT EXISTS(SELECT 1 FROM public.lead_parser_work WHERE status IN ('pending','processing')) THEN UPDATE public.lead_parser_job SET status='completed',updated_at=now() WHERE id=1; END IF;
 RETURN jsonb_build_object('status','running','rows',result);
END $$;
REVOKE ALL ON FUNCTION public.parser_claim_batch(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.parser_claim_batch(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.parser_complete_batch(p_lease uuid,p_results jsonb) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE expected integer; saved integer;
BEGIN
 PERFORM 1 FROM public.lead_parser_work WHERE lease_id=p_lease AND status='processing' FOR UPDATE;
 SELECT count(*) INTO expected FROM public.lead_parser_work WHERE lease_id=p_lease AND status='processing';
 IF expected=0 OR expected<>jsonb_array_length(p_results) OR (SELECT count(DISTINCT x.lead_id) FROM jsonb_to_recordset(p_results) x(lead_id uuid))<>expected THEN RAISE EXCEPTION 'Incomplete parser batch'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_to_recordset(p_results) x(lead_id uuid) WHERE NOT EXISTS(SELECT 1 FROM public.lead_parser_work w WHERE w.lead_id=x.lead_id AND w.lease_id=p_lease AND w.status='processing')) THEN RAISE EXCEPTION 'Parser lease mismatch'; END IF;
 INSERT INTO public.lead_parser_results(lead_id,phone_e164,phone_type,ch_status,ch_number,score,route,reason)
 SELECT x.lead_id,x.phone_e164,x.phone_type,x.ch_status,x.ch_number,x.score,x.route,x.reason FROM jsonb_to_recordset(p_results) x(lead_id uuid,phone_e164 text,phone_type text,ch_status text,ch_number text,score numeric,route text,reason text)
 WHERE NOT EXISTS(SELECT 1 FROM public.lead_parser_results r WHERE r.lead_id=x.lead_id) ON CONFLICT(lead_id) DO NOTHING;
 GET DIAGNOSTICS saved=ROW_COUNT;
 UPDATE public.lead_parser_work SET status='completed',lease_until=NULL,last_error=NULL WHERE lease_id=p_lease AND status='processing';
 UPDATE public.lead_parser_job SET updated_at=now() WHERE id=1;
 RETURN saved;
END $$;
REVOKE ALL ON FUNCTION public.parser_complete_batch(uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.parser_complete_batch(uuid,jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.parser_fail_batch(p_lease uuid,p_error text,p_pause boolean DEFAULT false) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 UPDATE public.lead_parser_work SET status=CASE WHEN attempts>=3 THEN 'failed' ELSE 'pending' END,lease_id=NULL,lease_until=NULL,last_error=left(p_error,300) WHERE lease_id=p_lease AND status='processing';
 IF p_pause OR EXISTS(SELECT 1 FROM public.lead_parser_work WHERE status='failed') THEN UPDATE public.lead_parser_job SET status='paused',pause_reason=left(p_error,300),updated_at=now() WHERE id=1; END IF;
END $$;
REVOKE ALL ON FUNCTION public.parser_fail_batch(uuid,text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.parser_fail_batch(uuid,text,boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.parser_check_summary() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Admin only'; END IF;
 RETURN (SELECT jsonb_build_object('checked',count(*),'passed',count(*) FILTER(WHERE nullif(trim(phone_e164),'') IS NOT NULL AND ch_status='Active'),'failed',count(*) FILTER(WHERE nullif(trim(phone_e164),'') IS NULL OR ch_status IS DISTINCT FROM 'Active'),'archived',(SELECT count(*) FROM public.leads WHERE parser_archived_at IS NOT NULL),'remaining',(SELECT count(*) FROM public.lead_parser_work WHERE status<>'completed'),'status',(SELECT status FROM public.lead_parser_job WHERE id=1),'pause_reason',(SELECT pause_reason FROM public.lead_parser_job WHERE id=1)) FROM public.lead_parser_results);
END $$;
REVOKE ALL ON FUNCTION public.parser_check_summary() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.parser_check_summary() TO authenticated,service_role;