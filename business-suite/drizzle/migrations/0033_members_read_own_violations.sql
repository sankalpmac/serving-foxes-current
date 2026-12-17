CREATE POLICY "members read own attendance violations"
ON public.attendance_violations
FOR SELECT
TO authenticated
USING (user_id = auth.uid());