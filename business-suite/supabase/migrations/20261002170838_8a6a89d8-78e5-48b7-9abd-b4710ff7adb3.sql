CREATE TABLE public.work_sessions (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_at TIMESTAMPTZ,
  note TEXT,
  edited_by_admin BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT work_sessions_order CHECK (ended_at IS NULL OR ended_at >= started_at)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.work_sessions TO authenticated;
GRANT ALL ON public.work_sessions TO service_role;
ALTER TABLE public.work_sessions ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX work_sessions_one_open ON public.work_sessions (user_id) WHERE ended_at IS NULL;
CREATE INDEX work_sessions_started ON public.work_sessions (started_at DESC);
CREATE INDEX work_sessions_user_started ON public.work_sessions (user_id, started_at DESC);

CREATE POLICY "Members read own sessions" ON public.work_sessions FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Members start own sessions" ON public.work_sessions FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND edited_by_admin = false);
CREATE POLICY "Members end own open sessions" ON public.work_sessions FOR UPDATE TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'))
  WITH CHECK (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins delete sessions" ON public.work_sessions FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- Members may only stamp the end time on their own open session; admins can edit anything.
CREATE OR REPLACE FUNCTION public.guard_work_session_update()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF public.has_role(auth.uid(), 'admin') THEN
    RETURN NEW;
  END IF;
  IF OLD.ended_at IS NOT NULL OR NEW.started_at <> OLD.started_at OR NEW.user_id <> OLD.user_id
     OR NEW.edited_by_admin <> OLD.edited_by_admin THEN
    RAISE EXCEPTION 'Only an open session can be ended';
  END IF;
  NEW.ended_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER work_sessions_guard BEFORE UPDATE ON public.work_sessions
  FOR EACH ROW EXECUTE FUNCTION public.guard_work_session_update();

CREATE OR REPLACE FUNCTION public.guard_work_session_insert()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    NEW.started_at := now();
    NEW.ended_at := NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER work_sessions_insert_guard BEFORE INSERT ON public.work_sessions
  FOR EACH ROW EXECUTE FUNCTION public.guard_work_session_insert();