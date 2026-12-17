CREATE TABLE public.email_finder_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  columns text[] NOT NULL DEFAULT '{}',
  website_column text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.email_finder_jobs TO authenticated;
GRANT ALL ON public.email_finder_jobs TO service_role;
ALTER TABLE public.email_finder_jobs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "approved manage finder jobs" ON public.email_finder_jobs FOR ALL TO authenticated
  USING (public.is_approved(auth.uid())) WITH CHECK (public.is_approved(auth.uid()));

CREATE TABLE public.email_finder_rows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL REFERENCES public.email_finder_jobs(id) ON DELETE CASCADE,
  website text,
  data jsonb NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'pending',
  emails text[] NOT NULL DEFAULT '{}',
  pages_checked int NOT NULL DEFAULT 0,
  error text,
  claimed_at timestamptz,
  processed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX efr_job_status_idx ON public.email_finder_rows(job_id, status);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.email_finder_rows TO authenticated;
GRANT ALL ON public.email_finder_rows TO service_role;
ALTER TABLE public.email_finder_rows ENABLE ROW LEVEL SECURITY;
CREATE POLICY "approved manage finder rows" ON public.email_finder_rows FOR ALL TO authenticated
  USING (public.is_approved(auth.uid())) WITH CHECK (public.is_approved(auth.uid()));

CREATE OR REPLACE FUNCTION public.email_finder_job_stats()
RETURNS TABLE(job_id uuid, total bigint, pending bigint, done bigint, failed bigint, with_emails bigint)
LANGUAGE sql STABLE SET search_path TO 'public' AS $$
  SELECT job_id, count(*),
    count(*) FILTER (WHERE status IN ('pending','processing')),
    count(*) FILTER (WHERE status = 'done'),
    count(*) FILTER (WHERE status = 'failed'),
    count(*) FILTER (WHERE cardinality(emails) > 0)
  FROM public.email_finder_rows GROUP BY job_id;
$$;
GRANT EXECUTE ON FUNCTION public.email_finder_job_stats() TO authenticated;