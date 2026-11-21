CREATE TABLE public.kero_voice_settings (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  voice_id text,
  voice_name text,
  enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.kero_voice_settings TO authenticated;
GRANT ALL ON public.kero_voice_settings TO service_role;
ALTER TABLE public.kero_voice_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read voice settings" ON public.kero_voice_settings FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));