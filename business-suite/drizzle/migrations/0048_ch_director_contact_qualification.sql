ALTER TABLE public.new_companies
 ADD COLUMN director_officers jsonb,
 ADD COLUMN other_companies jsonb,
 ADD COLUMN other_company_count int,
 ADD COLUMN contact_source text CHECK(contact_source IN ('own_website','director_other_company')),
 ADD COLUMN contact_company_name text,
 ADD COLUMN contact_company_number text,
 ADD COLUMN contact_director_name text,
 ADD COLUMN qualified boolean NOT NULL DEFAULT false;
ALTER TABLE public.new_companies DROP CONSTRAINT new_companies_enrichment_status_check;
ALTER TABLE public.new_companies ADD CONSTRAINT new_companies_enrichment_status_check CHECK(enrichment_status IN ('pending','found','no_website','error','no_phone','not_qualified'));
CREATE INDEX ch_qualified_idx ON public.new_companies(qualified,date_of_creation DESC,first_seen_at DESC);
CREATE OR REPLACE FUNCTION public.ch_claim_enrichment() RETURNS SETOF public.new_companies LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.ch_feed_settings; used int; available int;
BEGIN
 SELECT * INTO s FROM ch_feed_settings WHERE id=1 FOR UPDATE;
 IF NOT FOUND OR NOT s.enabled THEN RETURN; END IF;
 SELECT count(*) INTO used FROM new_companies WHERE enrichment_checked_at >= date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
 available:=least(1,greatest(0,s.daily_enrichment_cap-used));
 RETURN QUERY WITH picked AS (
 SELECT n.company_number FROM new_companies n WHERE n.lead_id IS NULL AND n.directors_status IN ('done','none')
 AND (n.enrichment_status='pending' OR (n.enrichment_status='no_phone' AND n.enrichment_attempts<2 AND n.enrichment_checked_at<now()-make_interval(days=>s.recheck_after_days)))
 AND (cardinality(s.sic_code_prefixes)=0 OR EXISTS(SELECT 1 FROM unnest(n.sic_codes) code,unnest(s.sic_code_prefixes) prefix WHERE starts_with(code,prefix)))
 AND (cardinality(s.postcode_prefixes)=0 OR EXISTS(SELECT 1 FROM unnest(s.postcode_prefixes) prefix WHERE starts_with(upper(replace(n.postal_code,' ','')),upper(replace(prefix,' ','')))))
 ORDER BY n.date_of_creation DESC NULLS LAST,n.first_seen_at DESC LIMIT available FOR UPDATE SKIP LOCKED
 ) UPDATE new_companies n SET enrichment_status='error',enrichment_attempts=enrichment_attempts+1,enrichment_checked_at=now() FROM picked p WHERE n.company_number=p.company_number RETURNING n.*;
END $$;
CREATE OR REPLACE FUNCTION public.ch_push_lead(p_number text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n public.new_companies; target uuid; tag uuid; contact text; first_director text; marker text; origin_line text; others text;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('ch-feed-lead-insert'));
 SELECT * INTO n FROM new_companies WHERE company_number=p_number FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF n.lead_id IS NOT NULL THEN RETURN n.lead_id; END IF;
 IF n.enrichment_status<>'found' OR NOT n.qualified OR nullif(btrim(n.phone),'') IS NULL THEN RETURN NULL; END IF;
 marker:='Companies House number: '||n.company_number;
 SELECT id INTO target FROM leads WHERE public.norm_phone(phone)=public.norm_phone(n.phone) OR position(marker||E'\n' IN coalesce(notes,'')||E'\n')>0 ORDER BY created_at,id LIMIT 1;
 IF target IS NULL THEN
 SELECT id INTO target FROM new_companies WHERE false;
 END IF;
 IF target IS NOT NULL THEN UPDATE new_companies SET lead_id=target WHERE company_number=p_number; RETURN target; END IF;
 SELECT id INTO tag FROM csv_sources WHERE label='Companies House – New Companies' AND deleting_at IS NULL ORDER BY created_at LIMIT 1;
 IF tag IS NULL THEN INSERT INTO csv_sources(label,file_name,created_by) VALUES('Companies House – New Companies','Companies House live feed',NULL) RETURNING id INTO tag; END IF;
 first_director:=CASE WHEN n.contact_source='director_other_company' THEN n.contact_director_name ELSE n.director_names[1] END;
 IF position(',' IN coalesce(first_director,''))>0 THEN contact:=initcap(btrim(substring(first_director FROM position(',' IN first_director)+1))||' '||btrim(split_part(first_director,',',1))); ELSE contact:=initcap(btrim(first_director)); END IF;
 origin_line:=CASE WHEN n.contact_source='director_other_company' THEN 'Phone from director''s other company: '||coalesce(n.contact_company_name,'')||' ('||coalesce(n.contact_company_number,'')||')' ELSE 'Phone from company website' END;
 SELECT string_agg(coalesce(c->>'company_name','')||' ('||coalesce(c->>'company_number','')||') — '||coalesce(c->>'director_name',''),E'\n') INTO others FROM jsonb_array_elements(coalesce(n.other_companies,'[]'::jsonb)) c;
 INSERT INTO leads(company,full_name,phone,email,website,source,notes,assigned_to,created_by)
 VALUES(n.company_name,coalesce(nullif(contact,''),n.company_name,n.company_number),n.phone,n.email,n.website,'Companies House',
 origin_line||E'\n'||marker||E'\nIncorporated: '||coalesce(n.date_of_creation::text,'')||E'\nSIC codes: '||coalesce(array_to_string(n.sic_codes,', '),'')||E'\nDirectors: '||coalesce(array_to_string(n.director_names,'; '),'')||E'\nRegistered office: '||coalesce(n.registered_office::text,'')||E'\nDirector''s other companies:\n'||coalesce(others,'None found'),NULL,NULL) RETURNING id INTO target;
 INSERT INTO csv_source_leads(source_id,lead_id) VALUES(tag,target) ON CONFLICT DO NOTHING;
 UPDATE csv_sources SET total_rows=total_rows+1,created_rows=created_rows+1 WHERE id=tag;
 UPDATE new_companies SET lead_id=target,pushed_to_leads_at=now() WHERE company_number=p_number;
 RETURN target;
END $$;
CREATE OR REPLACE FUNCTION public.ch_feed_summary() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT coalesce(public.is_approved(auth.uid()) AND public.is_manager(auth.uid()),false) THEN RAISE EXCEPTION 'Forbidden'; END IF;
 RETURN (SELECT jsonb_build_object('total',count(*),'qualified',count(*) FILTER(WHERE qualified),'with_website',count(*) FILTER(WHERE website IS NOT NULL),'added_today',count(*) FILTER(WHERE pushed_to_leads_at>=date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'),'usage_today',count(*) FILTER(WHERE enrichment_checked_at>=date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'),'last_stream_update',(SELECT updated_at FROM ch_stream_state WHERE id=1)) FROM new_companies);
END $$;
REVOKE ALL ON FUNCTION public.ch_push_lead(text),public.ch_claim_enrichment() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ch_push_lead(text),public.ch_claim_enrichment() TO service_role;
REVOKE ALL ON FUNCTION public.ch_feed_summary() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ch_feed_summary() TO authenticated;