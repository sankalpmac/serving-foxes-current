ALTER TABLE public.director_confirm_settings
  ADD COLUMN IF NOT EXISTS concern_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS concern_body text NOT NULL DEFAULT 'Oh great! We are Serving Foxes, and we help new businesses set up everything for free. Tell us your biggest concern right now:',
  ADD COLUMN IF NOT EXISTS concern_button_energy text NOT NULL DEFAULT 'Energy bills' CHECK (char_length(concern_button_energy) BETWEEN 1 AND 20),
  ADD COLUMN IF NOT EXISTS concern_button_bank text NOT NULL DEFAULT 'Bank & payments' CHECK (char_length(concern_button_bank) BETWEEN 1 AND 20),
  ADD COLUMN IF NOT EXISTS concern_button_funding text NOT NULL DEFAULT 'Funding' CHECK (char_length(concern_button_funding) BETWEEN 1 AND 20),
  ADD COLUMN IF NOT EXISTS concern_wait_seconds integer NOT NULL DEFAULT 180 CHECK (concern_wait_seconds BETWEEN 0 AND 3600),
  ADD COLUMN IF NOT EXISTS concern_no_reply_days integer NOT NULL DEFAULT 2 CHECK (concern_no_reply_days BETWEEN 1 AND 30);
ALTER TABLE public.director_confirmations
  ADD COLUMN IF NOT EXISTS concern_state text,
  ADD COLUMN IF NOT EXISTS concern_note text,
  ADD COLUMN IF NOT EXISTS concern_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS concern_provider_id text,
  ADD COLUMN IF NOT EXISTS concern_choice text,
  ADD COLUMN IF NOT EXISTS concern_button_id text,
  ADD COLUMN IF NOT EXISTS concern_text text,
  ADD COLUMN IF NOT EXISTS concern_answered_at timestamptz;
ALTER TABLE public.inbound_items ADD COLUMN IF NOT EXISTS hold_until timestamptz;
ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS caller_note text;