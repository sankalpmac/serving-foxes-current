CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, status, approved_at)
  VALUES (NEW.id, NEW.email, NEW.raw_user_meta_data ->> 'full_name', 'pending', NULL);
  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'member'::public.app_role);
  RETURN NEW;
END; $function$;