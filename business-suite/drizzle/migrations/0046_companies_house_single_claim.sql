CREATE OR REPLACE FUNCTION public.ch_claim_enrichment() RETURNS SETOF public.new_companies LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.ch_feed_settings; used int; available int;
BEGIN
 SELECT * INTO s FROM ch_feed_settings WHERE id=1 FOR UPDATE;
 IF NOT FOUND OR NOT s.enabled THEN RETURN; END IF;
 SELECT count(*) INTO used FROM new_companies WHERE enrichment_checked_at >= date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
 available:=least(1,greatest(0,s.daily_enrichment_cap-used));
 RETURN QUERY WITH picked AS (
 SELECT n.company_number FROM new_companies n WHERE n.directors_status IN ('done','none')
 AND (n.enrichment_status='pending' OR (n.enrichment_status='no_website' AND n.enrichment_attempts<2 AND n.enrichment_checked_at<now()-make_interval(days=>s.recheck_after_days)))
 AND (cardinality(s.sic_code_prefixes)=0 OR EXISTS(SELECT 1 FROM unnest(n.sic_codes) code,unnest(s.sic_code_prefixes) prefix WHERE starts_with(code,prefix)))
 AND (cardinality(s.postcode_prefixes)=0 OR EXISTS(SELECT 1 FROM unnest(s.postcode_prefixes) prefix WHERE starts_with(upper(replace(n.postal_code,' ','')),upper(replace(prefix,' ','')))))
 ORDER BY n.date_of_creation DESC NULLS LAST,n.first_seen_at DESC LIMIT available FOR UPDATE SKIP LOCKED
 ) UPDATE new_companies n SET enrichment_status='error',enrichment_attempts=enrichment_attempts+1,enrichment_checked_at=now() FROM picked p WHERE n.company_number=p.company_number RETURNING n.*;
END $$;