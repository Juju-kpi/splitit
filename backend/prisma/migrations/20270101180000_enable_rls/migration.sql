-- Ferme l'API publique de Supabase (roles anon / authenticated) sur toutes les
-- tables. Le serveur se connecte avec le role proprietaire : il n'est pas
-- concerne par RLS et continue de tout lire.
DO $$
DECLARE
  t record;
  r text;
BEGIN
  -- Garde-fou : si le role courant n'est pas proprietaire, activer RLS
  -- couperait le serveur. On s'arrete avant d'avoir rien change.
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tableowner <> current_user) THEN
    RAISE EXCEPTION 'Certaines tables n''appartiennent pas a % : verifier le role avant d''activer RLS', current_user;
  END IF;

  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;

  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', r);
      -- Et sur les tables que les prochaines migrations creeront.
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I', r);
    END IF;
  END LOOP;
END $$;
