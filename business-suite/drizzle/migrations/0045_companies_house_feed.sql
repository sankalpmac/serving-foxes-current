CREATE TABLE public.new_companies (
 company_number text PRIMARY KEY, company_name text, company_status text, company_type text,
 date_of_creation date, jurisdiction text, sic_codes text[], address_line_1 text, locality text, postal_code text, country text,
 registered_office jsonb, raw jsonb, director_names text[],
 directors_status text NOT NULL DEFAULT 'pending' CHECK (directors_status IN ('pending','done','none','error')),
 directors_checked_at timestamptz, website text, phone text, email text,
 enrichment_status text NOT NULL DEFAULT 'pending' CHECK(enrichment_status IN ('pending','found','no_website','error')),
 enrichment_attempts int NOT NULL DEFAULT 0 CHECK(enrichment_attempts>=0), enrichment_checked_at timestamptz,
 lead_id uuid, pushed_to_leads_at timestamptz, first_seen_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.new_companies TO authenticated;
GRANT ALL ON public.new_companies TO service_role;
ALTER TABLE public.new_companies ENABLE ROW LEVEL SECURITY;
CREATE POLICY ch_managers_read ON public.new_companies FOR SELECT TO authenticated USING(public.is_approved(auth.uid()) AND public.is_manager(auth.uid()));
CREATE INDEX ch_created_idx ON public.new_companies(date_of_creation DESC,first_seen_at DESC);
CREATE INDEX ch_sic_idx ON public.new_companies USING gin(sic_codes);
CREATE INDEX ch_directors_idx ON public.new_companies(directors_status);
CREATE INDEX ch_enrichment_idx ON public.new_companies(enrichment_status,enrichment_checked_at);
CREATE TABLE public.ch_stream_state(id int PRIMARY KEY CHECK(id=1),timepoint bigint,updated_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.ch_stream_state TO service_role;
ALTER TABLE public.ch_stream_state ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.ch_feed_settings(id int PRIMARY KEY CHECK(id=1),enabled boolean NOT NULL DEFAULT true,
 daily_enrichment_cap int NOT NULL DEFAULT 200 CHECK(daily_enrichment_cap>=0),
 sic_code_prefixes text[] NOT NULL DEFAULT '{}',postcode_prefixes text[] NOT NULL DEFAULT '{}',
 recheck_after_days int NOT NULL DEFAULT 30 CHECK(recheck_after_days>=1));
GRANT SELECT,UPDATE ON public.ch_feed_settings TO authenticated;
GRANT ALL ON public.ch_feed_settings TO service_role;
ALTER TABLE public.ch_feed_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY ch_settings_read ON public.ch_feed_settings FOR SELECT TO authenticated USING(public.is_approved(auth.uid()) AND public.is_manager(auth.uid()));
CREATE POLICY ch_settings_admin ON public.ch_feed_settings FOR UPDATE TO authenticated USING(public.is_approved(auth.uid()) AND public.has_role(auth.uid(),'admin')) WITH CHECK(public.is_approved(auth.uid()) AND public.has_role(auth.uid(),'admin'));
CREATE FUNCTION public.ch_claim_enrichment() RETURNS SETOF public.new_companies LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.ch_feed_settings; used int; available int;
BEGIN
 SELECT * INTO s FROM ch_feed_settings WHERE id=1 FOR UPDATE;
 IF NOT FOUND OR NOT s.enabled THEN RETURN; END IF;
 SELECT count(*) INTO used FROM new_companies WHERE enrichment_checked_at >= date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
 available:=least(5,greatest(0,s.daily_enrichment_cap-used));
 RETURN QUERY WITH picked AS (
 SELECT n.company_number FROM new_companies n WHERE n.directors_status IN ('done','none')
 AND (n.enrichment_status='pending' OR (n.enrichment_status='no_website' AND n.enrichment_attempts<2 AND n.enrichment_checked_at<now()-make_interval(days=>s.recheck_after_days)))
 AND (cardinality(s.sic_code_prefixes)=0 OR EXISTS(SELECT 1 FROM unnest(n.sic_codes) code,unnest(s.sic_code_prefixes) prefix WHERE starts_with(code,prefix)))
 AND (cardinality(s.postcode_prefixes)=0 OR EXISTS(SELECT 1 FROM unnest(s.postcode_prefixes) prefix WHERE starts_with(upper(replace(n.postal_code,' ','')),upper(replace(prefix,' ','')))))
 ORDER BY n.date_of_creation DESC NULLS LAST,n.first_seen_at DESC LIMIT available FOR UPDATE SKIP LOCKED
 ) UPDATE new_companies n SET enrichment_status='error',enrichment_attempts=enrichment_attempts+1,enrichment_checked_at=now() FROM picked p WHERE n.company_number=p.company_number RETURNING n.*;
END $$;
REVOKE ALL ON FUNCTION public.ch_claim_enrichment() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ch_claim_enrichment() TO service_role;
CREATE FUNCTION public.ch_claim_directors() RETURNS SETOF public.new_companies LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
 WITH picked AS (SELECT company_number FROM new_companies WHERE directors_status='pending' AND EXISTS(SELECT 1 FROM ch_feed_settings WHERE id=1 AND enabled) ORDER BY first_seen_at LIMIT 40 FOR UPDATE SKIP LOCKED)
 UPDATE new_companies n SET directors_status='error' FROM picked p WHERE n.company_number=p.company_number RETURNING n.*;
$$;
REVOKE ALL ON FUNCTION public.ch_claim_directors() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ch_claim_directors() TO service_role;
CREATE FUNCTION public.ch_website_key(p text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT lower(regexp_replace(regexp_replace(split_part(regexp_replace(btrim(coalesce(p,'')),'^https?://','','i'),'/',1),'^www\.','','i'),':(443|80)$',''))
$$;
CREATE FUNCTION public.ch_push_lead(p_number text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n public.new_companies; target uuid; tag uuid; contact text; first_director text; marker text;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('ch-feed-lead-insert'));
 SELECT * INTO n FROM new_companies WHERE company_number=p_number FOR UPDATE;
 IF NOT FOUND OR n.enrichment_status<>'found' OR nullif(n.website,'') IS NULL THEN RETURN NULL; END IF;
 IF n.lead_id IS NOT NULL THEN RETURN n.lead_id; END IF;
 marker:='Companies House number: '||n.company_number;
 SELECT id INTO target FROM leads WHERE ch_website_key(website)=ch_website_key(n.website) OR position(marker||E'\n' IN coalesce(notes,'')||E'\n')>0 ORDER BY created_at,id LIMIT 1;
 IF target IS NOT NULL THEN UPDATE new_companies SET lead_id=target WHERE company_number=p_number; RETURN target; END IF;
 SELECT id INTO tag FROM csv_sources WHERE label='Companies House – New Companies' AND deleting_at IS NULL ORDER BY created_at LIMIT 1;
 IF tag IS NULL THEN INSERT INTO csv_sources(label,file_name,created_by) VALUES('Companies House – New Companies','Companies House live feed',NULL) RETURNING id INTO tag; END IF;
 first_director:=n.director_names[1];
 IF position(',' IN coalesce(first_director,''))>0 THEN contact:=initcap(btrim(split_part(first_director,',',2))||' '||btrim(split_part(first_director,',',1))); ELSE contact:=first_director; END IF;
 INSERT INTO leads(company,full_name,phone,email,website,source,notes,assigned_to,created_by)
 VALUES(n.company_name,coalesce(nullif(contact,''),n.company_name,n.company_number),n.phone,n.email,n.website,'Companies House',
 marker||E'\nIncorporated: '||coalesce(n.date_of_creation::text,'')||E'\nSIC codes: '||coalesce(array_to_string(n.sic_codes,', '),'')||E'\nDirectors: '||coalesce(array_to_string(n.director_names,'; '),'')||E'\nRegistered office: '||coalesce(n.registered_office::text,''),NULL,NULL) RETURNING id INTO target;
 INSERT INTO csv_source_leads(source_id,lead_id) VALUES(tag,target) ON CONFLICT DO NOTHING;
 UPDATE csv_sources SET total_rows=total_rows+1,created_rows=created_rows+1 WHERE id=tag;
 UPDATE new_companies SET lead_id=target,pushed_to_leads_at=now() WHERE company_number=p_number;
 RETURN target;
END $$;
REVOKE ALL ON FUNCTION public.ch_push_lead(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ch_push_lead(text) TO service_role;
CREATE FUNCTION public.ch_feed_summary() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT coalesce(public.is_approved(auth.uid()) AND public.is_manager(auth.uid()),false) THEN RAISE EXCEPTION 'Forbidden'; END IF;
 RETURN (SELECT jsonb_build_object('total',count(*),'with_website',count(*) FILTER(WHERE website IS NOT NULL),'added_today',count(*) FILTER(WHERE pushed_to_leads_at>=date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'),'usage_today',count(*) FILTER(WHERE enrichment_checked_at>=date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'),'last_stream_update',(SELECT updated_at FROM ch_stream_state WHERE id=1)) FROM new_companies);
END $$;
REVOKE ALL ON FUNCTION public.ch_feed_summary() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ch_feed_summary() TO authenticated;
