CREATE OR REPLACE FUNCTION public.saved_whatsapp_recipient(p_lead uuid,p_phone text) RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$ DECLARE l public.leads; chosen text:=regexp_replace(coalesce(p_phone,''),'[^0-9]','','g');BEGIN
 IF NOT public.can_email_lead(p_lead) THEN RAISE EXCEPTION 'This prospect is not available to you';END IF;
 SELECT * INTO l FROM public.leads WHERE id=p_lead;
 IF chosen ~ '^00' THEN chosen:=substring(chosen FROM 3);ELSIF chosen ~ '^0' THEN chosen:='44'||substring(chosen FROM 2);END IF;
 IF chosen !~ '^[1-9][0-9]{7,14}$' OR NOT coalesce(public.norm_phone(l.phone)=public.norm_phone(chosen) OR EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(l.additional_contacts,'[]')) c WHERE public.norm_phone(c->>'phone')=public.norm_phone(chosen)),false) THEN RAISE EXCEPTION 'Choose a number saved on this prospect';END IF;
 IF EXISTS(SELECT 1 FROM public.leads s WHERE s.contact_stopped_at IS NOT NULL AND (public.norm_phone(s.phone)=public.norm_phone(chosen) OR EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(s.additional_contacts,'[]')) c WHERE public.norm_phone(c->>'phone')=public.norm_phone(chosen)))) THEN RAISE EXCEPTION 'This number has opted out of contact';END IF;
 RETURN chosen;END $$;
REVOKE ALL ON FUNCTION public.saved_whatsapp_recipient(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.saved_whatsapp_recipient(uuid,text) TO authenticated;