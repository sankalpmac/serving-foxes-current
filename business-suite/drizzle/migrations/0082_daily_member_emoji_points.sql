CREATE TABLE public.daily_member_points (
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 day date NOT NULL,
 unicorn_points integer NOT NULL DEFAULT 3 CHECK (unicorn_points >= 0),
 popcorn_points integer NOT NULL DEFAULT 3 CHECK (popcorn_points >= 0),
 note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 280),
 updated_by uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (user_id, day)
);
GRANT SELECT, INSERT, UPDATE ON public.daily_member_points TO authenticated;
GRANT ALL ON public.daily_member_points TO service_role;
ALTER TABLE public.daily_member_points ENABLE ROW LEVEL SECURITY;
CREATE POLICY points_read ON public.daily_member_points FOR SELECT TO authenticated USING (public.is_approved(auth.uid()) AND (user_id = auth.uid() OR public.can_view_team(auth.uid())));
CREATE POLICY points_insert ON public.daily_member_points FOR INSERT TO authenticated WITH CHECK (public.is_approved(auth.uid()) AND public.can_view_team(auth.uid()) AND public.is_approved(user_id) AND updated_by = auth.uid());
CREATE POLICY points_update ON public.daily_member_points FOR UPDATE TO authenticated USING (public.is_approved(auth.uid()) AND public.can_view_team(auth.uid())) WITH CHECK (public.is_approved(auth.uid()) AND public.can_view_team(auth.uid()) AND public.is_approved(user_id) AND updated_by = auth.uid());
CREATE FUNCTION public.validate_daily_member_points() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$ BEGIN
 IF NEW.day > (now() AT TIME ZONE 'Europe/London')::date THEN RAISE EXCEPTION 'Future points are not available'; END IF;
 NEW.updated_at := now();
 RETURN NEW;
END $$;
CREATE TRIGGER validate_daily_points BEFORE INSERT OR UPDATE ON public.daily_member_points FOR EACH ROW EXECUTE FUNCTION public.validate_daily_member_points();