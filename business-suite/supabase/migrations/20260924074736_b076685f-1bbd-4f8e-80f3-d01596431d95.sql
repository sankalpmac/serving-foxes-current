CREATE TABLE public.ai_usage_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  feature text NOT NULL,
  model text NOT NULL,
  input_tokens integer NOT NULL DEFAULT 0,
  output_tokens integer NOT NULL DEFAULT 0,
  cost_usd numeric(12,8) NOT NULL DEFAULT 0,
  website text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.ai_usage_logs TO authenticated;
GRANT ALL ON public.ai_usage_logs TO service_role;
ALTER TABLE public.ai_usage_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "signed in can read ai usage" ON public.ai_usage_logs FOR SELECT TO authenticated USING (true);
CREATE POLICY "signed in can log ai usage" ON public.ai_usage_logs FOR INSERT TO authenticated WITH CHECK (true);
CREATE INDEX ai_usage_logs_created_idx ON public.ai_usage_logs (created_at DESC);