ALTER TABLE public.new_companies ADD COLUMN directors_attempts int NOT NULL DEFAULT 0 CHECK(directors_attempts>=0);
CREATE OR REPLACE FUNCTION public.ch_error_retryable(status text, attempts int, checked_at timestamptz, at_time timestamptz) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=public AS $$ SELECT coalesce(status='error' AND attempts<3 AND checked_at<at_time-interval '30 minutes',false) $$;
REVOKE ALL ON FUNCTION public.ch_error_retryable(text,int,timestamptz,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ch_error_retryable(text,int,timestamptz,timestamptz) TO service_role;
CREATE OR REPLACE FUNCTION public.ch_claim_directors() RETURNS SETOF public.new_companies LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
 WITH picked AS (SELECT company_number FROM new_companies WHERE (directors_status='pending' OR public.ch_error_retryable(directors_status,directors_attempts,directors_checked_at,now())) AND EXISTS(SELECT 1 FROM ch_feed_settings WHERE id=1 AND enabled) ORDER BY first_seen_at LIMIT 40 FOR UPDATE SKIP LOCKED)
 UPDATE new_companies n SET directors_status='error',directors_attempts=directors_attempts+1,directors_checked_at=now() FROM picked p WHERE n.company_number=p.company_number RETURNING n.*;
$$;
CREATE OR REPLACE FUNCTION public.ch_claim_enrichment() RETURNS SETOF public.new_companies LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.ch_feed_settings; used int; available int;
BEGIN
 SELECT * INTO s FROM ch_feed_settings WHERE id=1 FOR UPDATE;
 IF NOT FOUND OR NOT s.enabled THEN RETURN; END IF;
 SELECT count(*) INTO used FROM new_companies WHERE enrichment_checked_at >= date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
 available:=least(1,greatest(0,s.daily_enrichment_cap-used));
 RETURN QUERY WITH picked AS (
 SELECT n.company_number FROM new_companies n WHERE n.lead_id IS NULL AND n.directors_status IN ('done','none')
 AND (n.enrichment_status='pending' OR public.ch_error_retryable(n.enrichment_status,n.enrichment_attempts,n.enrichment_checked_at,now()) OR (n.enrichment_status='no_phone' AND n.enrichment_attempts<2 AND n.enrichment_checked_at<now()-make_interval(days=>s.recheck_after_days)))
 AND (cardinality(s.sic_code_prefixes)=0 OR EXISTS(SELECT 1 FROM unnest(n.sic_codes) code,unnest(s.sic_code_prefixes) prefix WHERE starts_with(code,prefix)))
 AND (cardinality(s.postcode_prefixes)=0 OR EXISTS(SELECT 1 FROM unnest(s.postcode_prefixes) prefix WHERE starts_with(upper(replace(n.postal_code,' ','')),upper(replace(prefix,' ','')))))
 ORDER BY n.date_of_creation DESC NULLS LAST,n.first_seen_at DESC LIMIT available FOR UPDATE SKIP LOCKED
 ) UPDATE new_companies n SET enrichment_status='error',enrichment_attempts=enrichment_attempts+1,enrichment_checked_at=now() FROM picked p WHERE n.company_number=p.company_number RETURNING n.*;
END $$;
REVOKE ALL ON FUNCTION public.ch_claim_directors(),public.ch_claim_enrichment() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ch_claim_directors(),public.ch_claim_enrichment() TO service_role;
CREATE OR REPLACE FUNCTION public.ch_push_lead(p_number text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n public.new_companies; target uuid; tag uuid; contact text; first_director text; marker text; origin_line text; others text; verification_line text;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('ch-feed-lead-insert'));
 SELECT * INTO n FROM new_companies WHERE company_number=p_number FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF n.lead_id IS NOT NULL THEN RETURN n.lead_id; END IF;
 IF n.enrichment_status<>'found' OR NOT n.qualified OR nullif(btrim(n.phone),'') IS NULL OR n.website_verified_by IS NULL OR nullif(btrim(n.website_verified_url),'') IS NULL OR nullif(btrim(n.website),'') IS NULL THEN RETURN NULL; END IF;
 marker:='Companies House number: '||n.company_number;
 SELECT l.id INTO target FROM leads l WHERE public.norm_phone(l.phone)=public.norm_phone(n.phone) OR position(marker||E'\n' IN coalesce(l.notes,'')||E'\n')>0 OR EXISTS(SELECT 1 FROM new_companies c WHERE c.company_number=p_number AND c.lead_id=l.id) ORDER BY l.created_at,l.id LIMIT 1;
 IF target IS NOT NULL THEN UPDATE new_companies SET lead_id=target WHERE company_number=p_number; RETURN target; END IF;
 SELECT id INTO tag FROM csv_sources WHERE label='Companies House – New Companies' AND deleting_at IS NULL ORDER BY created_at LIMIT 1;
 IF tag IS NULL THEN INSERT INTO csv_sources(label,file_name,created_by) VALUES('Companies House – New Companies','Companies House live feed',NULL) RETURNING id INTO tag; END IF;
 first_director:=CASE WHEN n.contact_source='director_other_company' THEN n.contact_director_name ELSE n.director_names[1] END;
 IF position(',' IN coalesce(first_director,''))>0 THEN contact:=initcap(btrim(substring(first_director FROM position(',' IN first_director)+1))||' '||btrim(split_part(first_director,',',1))); ELSE contact:=initcap(btrim(first_director)); END IF;
 origin_line:=CASE WHEN n.contact_source='director_other_company' THEN CASE WHEN EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(n.other_companies,'[]'::jsonb)) c WHERE c->>'company_number'=n.contact_company_number AND c->>'director_name'=n.contact_director_name AND c->>'matched_by'='name_and_dob') THEN 'Phone from director''s other company (matched by name and date of birth): ' ELSE 'Phone from director''s other company: ' END||coalesce(n.contact_company_name,'')||' ('||coalesce(n.contact_company_number,'')||')' ELSE 'Phone from company website' END;
 verification_line:=CASE WHEN n.website_verified_by='company_number' THEN 'Website verified by company number on ' ELSE 'Website verified by registered name on ' END||n.website_verified_url;
 SELECT string_agg(coalesce(c->>'company_name','')||' ('||coalesce(c->>'company_number','')||') — '||coalesce(c->>'director_name','')||CASE WHEN c->>'matched_by'='name_and_dob' THEN ' (matched by name + DOB)' ELSE '' END,E'\n') INTO others FROM jsonb_array_elements(coalesce(n.other_companies,'[]'::jsonb)) c;
 INSERT INTO leads(company,full_name,phone,email,website,source,notes,assigned_to,created_by)
 VALUES(n.company_name,coalesce(nullif(contact,''),n.company_name,n.company_number),n.phone,n.email,n.website,'Companies House',origin_line||E'\n'||verification_line||E'\n'||marker||E'\nIncorporated: '||coalesce(n.date_of_creation::text,'')||E'\nSIC codes: '||coalesce(array_to_string(n.sic_codes,', '),'')||E'\nDirectors: '||coalesce(array_to_string(n.director_names,'; '),'')||E'\nRegistered office: '||coalesce(n.registered_office::text,'')||E'\nDirector''s other companies:\n'||coalesce(others,'None found'),NULL,NULL) RETURNING id INTO target;
 INSERT INTO csv_source_leads(source_id,lead_id) VALUES(tag,target) ON CONFLICT DO NOTHING;
 UPDATE csv_sources SET total_rows=total_rows+1,created_rows=created_rows+1 WHERE id=tag;
 UPDATE new_companies SET lead_id=target,pushed_to_leads_at=now() WHERE company_number=p_number;
 RETURN target;
END $$;
REVOKE ALL ON FUNCTION public.ch_push_lead(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ch_push_lead(text) TO service_role;