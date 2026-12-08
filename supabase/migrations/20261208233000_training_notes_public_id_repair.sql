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
