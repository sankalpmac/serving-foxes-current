CREATE OR REPLACE FUNCTION public.follow_up_source_defaults()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$ BEGIN
IF TG_TABLE_NAME='lemlist_replies' THEN
  UPDATE public.leads SET follow_up_direction='inbound',lead_source='lemlist_reply' WHERE id=NEW.lead_id;
  INSERT INTO public.inbound_lead_events(lead_id,source,external_id,received_at,process) SELECT NEW.lead_id,'lemlist_reply',NEW.activity_id,NEW.received_at,l.process FROM public.leads l WHERE id=NEW.lead_id ON CONFLICT(source,external_id) DO NOTHING;
ELSIF TG_TABLE_NAME='new_companies' THEN
  IF NEW.lead_id IS NOT NULL THEN
    UPDATE public.leads SET process=coalesce(process,'account_opening'),lead_source=coalesce(lead_source,'companies_house') WHERE id=NEW.lead_id;
  END IF;
ELSIF TG_TABLE_NAME='lead_emails' THEN
  IF NEW.kind IN ('funding','energy') THEN
    UPDATE public.leads SET process=coalesce(process,NEW.kind::public.follow_up_process) WHERE id=NEW.lead_id;
  END IF;
END IF;
RETURN NEW; END $function$;