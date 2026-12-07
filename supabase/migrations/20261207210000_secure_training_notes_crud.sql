ALTER TABLE public.training_notes
  ADD COLUMN IF NOT EXISTS public_id uuid;

UPDATE public.training_notes
SET public_id = gen_random_uuid()
WHERE public_id IS NULL;

ALTER TABLE public.training_notes
  ALTER COLUMN public_id SET DEFAULT gen_random_uuid(),
  ALTER COLUMN public_id SET NOT NULL;

ALTER TABLE public.training_notes
  DROP CONSTRAINT IF EXISTS training_notes_title_key;

CREATE UNIQUE INDEX IF NOT EXISTS training_notes_public_id_key
  ON public.training_notes (public_id);

CREATE UNIQUE INDEX IF NOT EXISTS training_notes_owner_title_key
  ON public.training_notes (owner_id, title);

ALTER TABLE public.training_notes ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE public.training_notes
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.training_notes TO service_role;

REVOKE ALL PRIVILEGES ON SEQUENCE public.training_notes_id_seq
  FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE, SELECT ON SEQUENCE public.training_notes_id_seq TO service_role;

CREATE TABLE IF NOT EXISTS public.training_note_bootstrap (
  owner_id uuid PRIMARY KEY,
  initialized_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.training_note_bootstrap ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE public.training_note_bootstrap
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON TABLE public.training_note_bootstrap TO service_role;
