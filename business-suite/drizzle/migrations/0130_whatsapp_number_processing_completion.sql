ALTER TABLE public.whatsapp_webhook_events ADD COLUMN tagged_at timestamptz;
UPDATE public.whatsapp_webhook_events SET tagged_at=processed_at WHERE processed_at IS NOT NULL;
CREATE INDEX whatsapp_number_processing_pending ON public.whatsapp_webhook_events(retry_at) WHERE processed_at IS NOT NULL AND tagged_at IS NULL;