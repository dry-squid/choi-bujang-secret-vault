ALTER TABLE public.training_notes ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE public.training_notes
  FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON TABLE public.training_notes TO service_role;
