ALTER POLICY "Signed in users can read models"
ON public.ai_models
TO authenticated
USING (is_active = true);

-- Regression checks evaluate the installed policy against both model states.
DO $$
DECLARE
  read_rule text;
  visible boolean;
BEGIN
  SELECT qual INTO STRICT read_rule
  FROM pg_policies
  WHERE schemaname = 'public' AND tablename = 'ai_models'
    AND policyname = 'Signed in users can read models'
    AND cmd = 'SELECT' AND roles = ARRAY['authenticated']::name[];

  EXECUTE format('SELECT %s FROM (SELECT true AS is_active) AS model', read_rule) INTO visible;
  IF visible IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Active models must remain readable by signed-in users';
  END IF;

  EXECUTE format('SELECT %s FROM (SELECT false AS is_active) AS model', read_rule) INTO visible;
  IF visible IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Inactive models must not be readable by ordinary signed-in users';
  END IF;
END
$$;