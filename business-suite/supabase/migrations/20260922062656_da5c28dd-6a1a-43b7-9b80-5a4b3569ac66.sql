
ALTER TABLE public.profiles ADD COLUMN voiso_user_id TEXT;

CREATE POLICY "approved read cvs" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'cvs' AND public.is_approved(auth.uid()));
CREATE POLICY "approved upload cvs" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'cvs' AND public.is_approved(auth.uid()));
CREATE POLICY "approved update cvs" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'cvs' AND public.is_approved(auth.uid()));
CREATE POLICY "admin delete cvs" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'cvs' AND public.has_role(auth.uid(), 'admin'));
