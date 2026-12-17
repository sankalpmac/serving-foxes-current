CREATE TABLE public.daily_achievements (
 user_id uuid NOT NULL REFERENCES public.profiles(id),
 day date NOT NULL,
 interested integer NOT NULL DEFAULT 0 CHECK(interested>=0),
 confirmed integer NOT NULL DEFAULT 0 CHECK(confirmed>=0),
 onboarding integer NOT NULL DEFAULT 0 CHECK(onboarding>=0),
 interested_target integer NOT NULL DEFAULT 5 CHECK(interested_target=5),
 confirmed_target integer NOT NULL DEFAULT 2 CHECK(confirmed_target=2),
 onboarding_target integer NOT NULL DEFAULT 1 CHECK(onboarding_target=1),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,day)
);
GRANT SELECT, INSERT, UPDATE ON public.daily_achievements TO authenticated;
GRANT ALL ON public.daily_achievements TO service_role;
ALTER TABLE public.daily_achievements ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Achievement managers read daily counts" ON public.daily_achievements FOR SELECT TO authenticated USING(public.is_approved(auth.uid()) AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'hr_consultant')));
CREATE POLICY "Achievement managers insert daily counts" ON public.daily_achievements FOR INSERT TO authenticated WITH CHECK(public.is_approved(auth.uid()) AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'hr_consultant')));
CREATE POLICY "Achievement managers update daily counts" ON public.daily_achievements FOR UPDATE TO authenticated USING(public.is_approved(auth.uid()) AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'hr_consultant'))) WITH CHECK(public.is_approved(auth.uid()) AND (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'hr_consultant')));
CREATE OR REPLACE FUNCTION public.weekly_achievements(p_user uuid,p_from date,p_to date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE private_counts boolean;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_approved(auth.uid()) OR (p_user IS DISTINCT FROM auth.uid() AND NOT public.can_view_team(auth.uid())) THEN RAISE EXCEPTION 'Not permitted'; END IF;
 IF p_user IS NULL OR p_from IS NULL OR p_to IS NULL OR p_to<p_from OR p_to-p_from>27 THEN RAISE EXCEPTION 'Choose up to four weeks of dates'; END IF;
 private_counts:=public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'hr_consultant');
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('day',d.day::date,'recorded',a.day IS NOT NULL,'confirmed_full',coalesce(a.confirmed>=a.confirmed_target,false)) || CASE WHEN private_counts THEN jsonb_build_object('interested',coalesce(a.interested,0),'confirmed',coalesce(a.confirmed,0),'onboarding',coalesce(a.onboarding,0),'interested_target',5,'confirmed_target',2,'onboarding_target',1) ELSE '{}'::jsonb END ORDER BY d.day),'[]'::jsonb) FROM generate_series(p_from::timestamp,p_to::timestamp,interval '1 day') d(day) LEFT JOIN public.daily_achievements a ON a.user_id=p_user AND a.day=d.day::date);
END $$;
REVOKE ALL ON FUNCTION public.weekly_achievements(uuid,date,date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.weekly_achievements(uuid,date,date) TO authenticated,service_role;