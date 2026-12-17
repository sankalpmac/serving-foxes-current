ALTER TABLE public.new_companies ADD COLUMN website_verified_by text CHECK (website_verified_by IN ('company_number','company_name')), ADD COLUMN website_verified_url text;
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
 origin_line:=CASE WHEN n.contact_source='director_other_company' THEN 'Phone from director''s other company: '||coalesce(n.contact_company_name,'')||' ('||coalesce(n.contact_company_number,'')||')' ELSE 'Phone from company website' END;
 verification_line:=CASE WHEN n.website_verified_by='company_number' THEN 'Website verified by company number on ' ELSE 'Website verified by registered name on ' END||n.website_verified_url;
 SELECT string_agg(coalesce(c->>'company_name','')||' ('||coalesce(c->>'company_number','')||') — '||coalesce(c->>'director_name',''),E'\n') INTO others FROM jsonb_array_elements(coalesce(n.other_companies,'[]'::jsonb)) c;
 INSERT INTO leads(company,full_name,phone,email,website,source,notes,assigned_to,created_by)
 VALUES(n.company_name,coalesce(nullif(contact,''),n.company_name,n.company_number),n.phone,n.email,n.website,'Companies House',origin_line||E'\n'||verification_line||E'\n'||marker||E'\nIncorporated: '||coalesce(n.date_of_creation::text,'')||E'\nSIC codes: '||coalesce(array_to_string(n.sic_codes,', '),'')||E'\nDirectors: '||coalesce(array_to_string(n.director_names,'; '),'')||E'\nRegistered office: '||coalesce(n.registered_office::text,'')||E'\nDirector''s other companies:\n'||coalesce(others,'None found'),NULL,NULL) RETURNING id INTO target;
 INSERT INTO csv_source_leads(source_id,lead_id) VALUES(tag,target) ON CONFLICT DO NOTHING;
 UPDATE csv_sources SET total_rows=total_rows+1,created_rows=created_rows+1 WHERE id=tag;
 UPDATE new_companies SET lead_id=target,pushed_to_leads_at=now() WHERE company_number=p_number;
 RETURN target;
END $$;
REVOKE ALL ON FUNCTION public.ch_push_lead(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ch_push_lead(text) TO service_role;