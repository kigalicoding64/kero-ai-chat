CREATE TABLE public.kero_developer_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  name text NOT NULL,
  key_prefix text NOT NULL,
  key_hash text NOT NULL UNIQUE,
  is_active boolean NOT NULL DEFAULT true,
  last_used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, UPDATE ON public.kero_developer_keys TO authenticated;
GRANT ALL ON public.kero_developer_keys TO service_role;
ALTER TABLE public.kero_developer_keys ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read own developer keys" ON public.kero_developer_keys FOR SELECT TO authenticated
  USING (user_id = auth.uid() AND public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins revoke own developer keys" ON public.kero_developer_keys FOR UPDATE TO authenticated
  USING (user_id = auth.uid() AND public.has_role(auth.uid(), 'admin'))
  WITH CHECK (user_id = auth.uid() AND public.has_role(auth.uid(), 'admin'));

CREATE TABLE public.kero_verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  developer_key_id uuid NOT NULL REFERENCES public.kero_developer_keys(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE,
  app_name text NOT NULL,
  phone text,
  status text NOT NULL DEFAULT 'pending',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  expires_at timestamptz NOT NULL,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX kero_verifications_key_idx ON public.kero_verifications(developer_key_id, created_at DESC);
GRANT ALL ON public.kero_verifications TO service_role;
ALTER TABLE public.kero_verifications ENABLE ROW LEVEL SECURITY;