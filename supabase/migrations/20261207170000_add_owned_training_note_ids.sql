ALTER TABLE public.training_notes
  ADD COLUMN IF NOT EXISTS public_id uuid;

UPDATE public.training_notes
SET public_id = gen_random_uuid()
WHERE public_id IS NULL;

ALTER TABLE public.training_notes
  ALTER COLUMN public_id SET DEFAULT gen_random_uuid(),
  ALTER COLUMN public_id SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS training_notes_public_id_key
  ON public.training_notes (public_id);

ALTER TABLE public.training_notes
  DROP CONSTRAINT IF EXISTS training_notes_title_key;

ALTER TABLE public.training_notes ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE public.training_notes
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL PRIVILEGES ON SEQUENCE public.training_notes_id_seq
  FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.training_notes TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.training_notes_id_seq TO service_role;
