ALTER TABLE public.candidates ADD COLUMN invite_count INTEGER NOT NULL DEFAULT 0;
UPDATE public.candidates SET invite_count = 1 WHERE invite_sent_at IS NOT NULL;