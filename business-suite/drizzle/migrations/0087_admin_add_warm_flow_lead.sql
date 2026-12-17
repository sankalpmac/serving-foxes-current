CREATE FUNCTION public.add_warm_flow_lead(p_company_name text, p_full_name text, p_phone text, p_email text DEFAULT NULL, p_website text DEFAULT NULL, p_company_number text DEFAULT NULL, p_notes text DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE actor uuid := auth.uid(); target uuid; tag uuid; number_key text; phone_key text;
BEGIN
 IF NOT coalesce(public.is_approved(actor) AND public.has_role(actor,'admin'),false) THEN RAISE EXCEPTION 'Only Admin can add Warm Flow leads'; END IF;
 IF nullif(btrim(p_company_name),'') IS NULL OR nullif(btrim(p_full_name),'') IS NULL OR nullif(btrim(p_phone),'') IS NULL THEN RAISE EXCEPTION 'Company, contact name and phone are required'; END IF;
 phone_key := public.norm_phone(p_phone);
 IF length(coalesce(phone_key,''))<7 THEN RAISE EXCEPTION 'Enter a valid phone number'; END IF;
 number_key := coalesce(nullif(upper(btrim(p_company_number)),''),'MANUAL-'||gen_random_uuid()::text);
 IF nullif(btrim(p_company_number),'') IS NOT NULL AND number_key !~ '^[A-Z0-9]{8}$' THEN RAISE EXCEPTION 'Enter an 8-character company number'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('ch-feed-lead-insert'));
 IF EXISTS(SELECT 1 FROM public.new_companies WHERE company_number=number_key) THEN RAISE EXCEPTION 'This company is already in Warm Flow'; END IF;
 IF EXISTS(SELECT 1 FROM public.leads WHERE public.norm_phone(phone)=phone_key) OR EXISTS(SELECT 1 FROM public.new_companies WHERE public.norm_phone(phone)=phone_key) THEN RAISE EXCEPTION 'This phone number already belongs to a prospect. Update the existing contact instead.'; END IF;
 SELECT id INTO tag FROM public.csv_sources WHERE label='Companies House – New Companies' AND deleting_at IS NULL ORDER BY created_at LIMIT 1;
 IF tag IS NULL THEN INSERT INTO public.csv_sources(label,file_name,created_by) VALUES('Companies House – New Companies','Warm Flow',actor) RETURNING id INTO tag; END IF;
 INSERT INTO public.leads(company,full_name,phone,email,website,source,notes,created_by) VALUES(btrim(p_company_name),btrim(p_full_name),btrim(p_phone),nullif(btrim(p_email),''),nullif(btrim(p_website),''),'Warm Flow',nullif(btrim(p_notes),''),actor) RETURNING id INTO target;
 INSERT INTO public.new_companies(company_number,company_name,director_names,contact_director_name,phone,email,website,lead_id,pushed_to_leads_at,directors_status,enrichment_status,raw) VALUES(number_key,btrim(p_company_name),ARRAY[btrim(p_full_name)],btrim(p_full_name),btrim(p_phone),nullif(btrim(p_email),''),nullif(btrim(p_website),''),target,now(),'done','found',jsonb_build_object('source','admin_manual','created_by',actor));
 INSERT INTO public.csv_source_leads(source_id,lead_id) VALUES(tag,target);
 UPDATE public.csv_sources SET total_rows=total_rows+1,created_rows=created_rows+1 WHERE id=tag;
 RETURN target;
END $$;
REVOKE ALL ON FUNCTION public.add_warm_flow_lead(text,text,text,text,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.add_warm_flow_lead(text,text,text,text,text,text,text) TO authenticated;