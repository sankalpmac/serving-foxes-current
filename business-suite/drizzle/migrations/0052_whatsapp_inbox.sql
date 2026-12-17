CREATE TABLE public.whatsapp_settings (id int PRIMARY KEY CHECK(id=1), template_name text NOT NULL DEFAULT '', language text NOT NULL DEFAULT 'en_GB', parameters jsonb NOT NULL DEFAULT '[]', updated_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT,INSERT,UPDATE ON public.whatsapp_settings TO authenticated; GRANT ALL ON public.whatsapp_settings TO service_role;
ALTER TABLE public.whatsapp_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY wa_settings_read ON public.whatsapp_settings FOR SELECT TO authenticated USING(public.is_approved(auth.uid()));
CREATE POLICY wa_settings_admin ON public.whatsapp_settings FOR ALL TO authenticated USING(public.has_role(auth.uid(),'admin')) WITH CHECK(public.has_role(auth.uid(),'admin'));
CREATE TABLE public.whatsapp_messages (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), lead_id uuid REFERENCES public.leads(id) ON DELETE SET NULL, phone text NOT NULL, direction text NOT NULL CHECK(direction IN ('inbound','outbound')), provider_id text UNIQUE, body text NOT NULL DEFAULT '', template_name text, state text NOT NULL DEFAULT 'sending', error jsonb, media jsonb, sent_by uuid, occurred_at timestamptz NOT NULL DEFAULT now(), sent_at timestamptz, delivered_at timestamptz, read_at timestamptz, failed_at timestamptz);
GRANT SELECT ON public.whatsapp_messages TO authenticated; GRANT ALL ON public.whatsapp_messages TO service_role;
ALTER TABLE public.whatsapp_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY wa_message_read ON public.whatsapp_messages FOR SELECT TO authenticated USING(public.is_approved(auth.uid()) AND (public.is_manager(auth.uid()) OR EXISTS(SELECT 1 FROM public.leads l WHERE l.id=lead_id AND l.assigned_to=auth.uid())));
CREATE INDEX wa_messages_lead ON public.whatsapp_messages(lead_id,occurred_at DESC); CREATE INDEX wa_messages_date ON public.whatsapp_messages(occurred_at DESC);
CREATE TABLE public.whatsapp_webhook_events (delivery_id text PRIMARY KEY, event text NOT NULL, payload jsonb NOT NULL, received_at timestamptz NOT NULL DEFAULT now(), processed_at timestamptz, processing_error text, retry_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.whatsapp_webhook_events TO authenticated; GRANT ALL ON public.whatsapp_webhook_events TO service_role;
ALTER TABLE public.whatsapp_webhook_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY wa_event_admin ON public.whatsapp_webhook_events FOR SELECT TO authenticated USING(public.has_role(auth.uid(),'admin'));
CREATE INDEX wa_event_pending ON public.whatsapp_webhook_events(retry_at) WHERE processed_at IS NULL;
CREATE TABLE public.whatsapp_status_events (delivery_id text NOT NULL REFERENCES public.whatsapp_webhook_events(delivery_id), item_index int NOT NULL, provider_id text NOT NULL, status text NOT NULL, provider_at timestamptz NOT NULL, errors jsonb, reconciled_at timestamptz, retry_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(delivery_id,item_index));
GRANT ALL ON public.whatsapp_status_events TO service_role; ALTER TABLE public.whatsapp_status_events ENABLE ROW LEVEL SECURITY;
CREATE INDEX wa_status_pending ON public.whatsapp_status_events(retry_at) WHERE reconciled_at IS NULL;
CREATE TABLE public.whatsapp_account_state (id int PRIMARY KEY CHECK(id=1), paused boolean NOT NULL DEFAULT false, reason text, updated_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.whatsapp_account_state TO authenticated; GRANT ALL ON public.whatsapp_account_state TO service_role; ALTER TABLE public.whatsapp_account_state ENABLE ROW LEVEL SECURITY;
CREATE POLICY wa_account_read ON public.whatsapp_account_state FOR SELECT TO authenticated USING(public.is_approved(auth.uid()));
CREATE FUNCTION public.whatsapp_reconcile(_provider_id text DEFAULT NULL) RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s record; n int:=0;
BEGIN
FOR s IN SELECT * FROM public.whatsapp_status_events WHERE reconciled_at IS NULL AND ((_provider_id IS NOT NULL AND provider_id=_provider_id) OR (_provider_id IS NULL AND retry_at<=now())) ORDER BY retry_at,provider_at LIMIT 100 FOR UPDATE SKIP LOCKED LOOP
UPDATE public.whatsapp_messages SET
sent_at=CASE WHEN s.status='sent' THEN COALESCE(sent_at,s.provider_at) ELSE sent_at END,
delivered_at=CASE WHEN s.status='delivered' THEN COALESCE(delivered_at,s.provider_at) ELSE delivered_at END,
read_at=CASE WHEN s.status='read' THEN COALESCE(read_at,s.provider_at) ELSE read_at END,
failed_at=CASE WHEN s.status='failed' THEN COALESCE(failed_at,s.provider_at) ELSE failed_at END,
error=CASE WHEN s.errors IS NOT NULL THEN s.errors ELSE error END,
state=CASE WHEN state='read' THEN state WHEN s.status='read' THEN 'read' WHEN state='delivered' THEN state WHEN s.status='delivered' THEN 'delivered' WHEN state='failed' THEN state WHEN s.status='failed' THEN 'failed' WHEN s.status='sent' THEN 'sent' ELSE state END
WHERE provider_id=s.provider_id;
IF FOUND THEN UPDATE public.whatsapp_status_events SET reconciled_at=now() WHERE delivery_id=s.delivery_id AND item_index=s.item_index; n:=n+1;
ELSE UPDATE public.whatsapp_status_events SET retry_at=now()+interval '5 minutes' WHERE delivery_id=s.delivery_id AND item_index=s.item_index; END IF;
END LOOP; RETURN n; END $$;
CREATE FUNCTION public.whatsapp_process_delivery(_delivery_id text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e record; v jsonb; m jsonb; s jsonb; i int:=0; lid uuid; phone_digits text; account_event text;
BEGIN
SELECT * INTO e FROM public.whatsapp_webhook_events WHERE delivery_id=_delivery_id FOR UPDATE;
IF NOT FOUND OR e.processed_at IS NOT NULL THEN RETURN; END IF;
v:=e.payload#>'{entry,0,changes,0,value}';
IF e.event IN ('whatsapp.message','whatsapp.smb_message_echoes') THEN
FOR m IN SELECT value FROM jsonb_array_elements(COALESCE(CASE WHEN e.event='whatsapp.message' THEN v->'messages' ELSE v->'message_echoes' END,'[]'::jsonb)) LOOP
phone_digits:=CASE WHEN e.event='whatsapp.message' THEN m->>'from' ELSE m->>'to' END;
SELECT id INTO lid FROM public.leads WHERE CASE WHEN regexp_replace(COALESCE(phone,''),'[^0-9]','','g') LIKE '0%' THEN '44'||substring(regexp_replace(phone,'[^0-9]','','g') FROM 2) ELSE regexp_replace(COALESCE(phone,''),'[^0-9]','','g') END=phone_digits ORDER BY created_at DESC LIMIT 1;
INSERT INTO public.whatsapp_messages(lead_id,phone,direction,provider_id,body,state,media,occurred_at) VALUES(lid,COALESCE(phone_digits,''),CASE WHEN e.event='whatsapp.message' THEN 'inbound' ELSE 'outbound' END,m->>'id',COALESCE(m#>>'{text,body}',m#>>'{button,text}',m#>>'{interactive,button_reply,title}',m#>>'{interactive,list_reply,title}',m#>>'{image,caption}',m#>>'{document,caption}','['||(m->>'type')||']'),'received',CASE WHEN m->>'type' IN ('image','document','audio','video','sticker') THEN m->(m->>'type') ELSE NULL END, to_timestamp((m->>'timestamp')::double precision)) ON CONFLICT(provider_id) DO NOTHING;
END LOOP;
END IF;
FOR s IN SELECT value FROM jsonb_array_elements(COALESCE(v->'statuses','[]'::jsonb)) LOOP
INSERT INTO public.whatsapp_status_events(delivery_id,item_index,provider_id,status,provider_at,errors) VALUES(_delivery_id,i,s->>'id',s->>'status',to_timestamp((s->>'timestamp')::double precision),s->'errors') ON CONFLICT DO NOTHING; i:=i+1;
END LOOP;
IF e.event='whatsapp.account_update' THEN
account_event:=v->>'event';
IF account_event IN ('PARTNER_REMOVED','PARTNER_APP_UNINSTALLED','ACCOUNT_OFFBOARDED') OR (account_event='DISABLED_UPDATE' AND v#>>'{ban_info,waba_ban_state}'='DISABLE') OR (account_event='ACCOUNT_DELETED' AND regexp_replace(COALESCE(v->>'phone_number',''),'[^0-9]','','g')='447983432006') OR account_event='ACCOUNT_RECONNECTED' THEN
INSERT INTO public.whatsapp_account_state(id,paused,reason) VALUES(1,account_event<>'ACCOUNT_RECONNECTED',account_event) ON CONFLICT(id) DO UPDATE SET paused=excluded.paused,reason=excluded.reason,updated_at=now(); END IF;
END IF;
PERFORM public.whatsapp_reconcile();
UPDATE public.whatsapp_webhook_events SET processed_at=now(),processing_error=NULL WHERE delivery_id=_delivery_id;
END $$;
REVOKE ALL ON FUNCTION public.whatsapp_reconcile(text),public.whatsapp_process_delivery(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.whatsapp_reconcile(text),public.whatsapp_process_delivery(text) TO service_role;