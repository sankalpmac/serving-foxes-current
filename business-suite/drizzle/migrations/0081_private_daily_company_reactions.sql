CREATE TABLE public.company_reactions(user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,day date NOT NULL,emoji text NOT NULL CHECK(emoji IN ('🌟','👏','💪','🚀','🤝','🌱')),set_by uuid NOT NULL REFERENCES public.profiles(id),updated_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(user_id,day));
GRANT SELECT ON public.company_reactions TO authenticated; GRANT ALL ON public.company_reactions TO service_role;
ALTER TABLE public.company_reactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_company_reactions ON public.company_reactions FOR SELECT TO authenticated USING(user_id=auth.uid() AND public.is_approved(auth.uid()));
CREATE FUNCTION public.set_company_reaction(p_user uuid,p_day date,p_emoji text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 IF NOT public.is_approved(auth.uid()) OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Only Admin can set company reactions'; END IF;
 IF p_day IS NULL OR p_day>(now() AT TIME ZONE 'Europe/London')::date THEN RAISE EXCEPTION 'Choose today or an earlier day'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_user AND status='approved') THEN RAISE EXCEPTION 'Member unavailable'; END IF;
 INSERT INTO public.company_reactions(user_id,day,emoji,set_by) VALUES(p_user,p_day,p_emoji,auth.uid()) ON CONFLICT(user_id,day) DO UPDATE SET emoji=EXCLUDED.emoji,set_by=EXCLUDED.set_by,updated_at=now();
END $$;
REVOKE ALL ON FUNCTION public.set_company_reaction(uuid,date,text) FROM PUBLIC,anon; GRANT EXECUTE ON FUNCTION public.set_company_reaction(uuid,date,text) TO authenticated;