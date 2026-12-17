-- Optional address for a member's CMS notification emails (attendance etc.); login email is used when empty.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS notification_email text;

UPDATE public.profiles
SET notification_email = 'dikshakumari2816@gmail.com'
WHERE id = '0eedd136-dae5-4669-99b2-f5cceaef4b35';