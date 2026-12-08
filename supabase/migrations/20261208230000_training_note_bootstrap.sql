CREATE TABLE IF NOT EXISTS public.training_note_bootstrap (
  owner_id uuid PRIMARY KEY,
  initialized_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.training_note_bootstrap ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE public.training_note_bootstrap
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON TABLE public.training_note_bootstrap TO service_role;
