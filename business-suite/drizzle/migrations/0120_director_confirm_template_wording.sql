ALTER TABLE public.director_confirm_settings ADD COLUMN IF NOT EXISTS sender_name text NOT NULL DEFAULT 'our new business accounts team';
ALTER TABLE public.director_confirm_settings ALTER COLUMN template_name SET DEFAULT 'sf_warm_flow_director_confirm';
UPDATE public.director_confirm_settings SET template_name='sf_warm_flow_director_confirm' WHERE id=1 AND template_name='sf_director_confirm';
ALTER TABLE public.director_confirmations DROP CONSTRAINT IF EXISTS director_confirmations_company_number_check;
ALTER TABLE public.director_confirmations ADD COLUMN IF NOT EXISTS director_first_name text;