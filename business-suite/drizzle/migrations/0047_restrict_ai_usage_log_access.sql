ALTER POLICY "signed in can read ai usage" ON public.ai_usage_logs
  TO authenticated
  USING (public.is_approved(auth.uid()) AND public.has_role(auth.uid(), 'admin'::public.app_role));
ALTER POLICY "signed in can log ai usage" ON public.ai_usage_logs
  TO authenticated
  WITH CHECK (public.is_approved(auth.uid()) AND public.has_role(auth.uid(), 'admin'::public.app_role));