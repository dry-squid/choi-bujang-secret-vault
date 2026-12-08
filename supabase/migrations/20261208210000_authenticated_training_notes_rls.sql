ALTER TABLE public.training_notes ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE public.training_notes
  FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.training_notes TO authenticated;

DROP POLICY IF EXISTS training_notes_authenticated_select_own ON public.training_notes;
CREATE POLICY training_notes_authenticated_select_own
  ON public.training_notes
  FOR SELECT
  TO authenticated
  USING (owner_id = auth.uid());

DROP POLICY IF EXISTS training_notes_authenticated_insert_own ON public.training_notes;
CREATE POLICY training_notes_authenticated_insert_own
  ON public.training_notes
  FOR INSERT
  TO authenticated
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS training_notes_authenticated_update_own ON public.training_notes;
CREATE POLICY training_notes_authenticated_update_own
  ON public.training_notes
  FOR UPDATE
  TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS training_notes_authenticated_delete_own ON public.training_notes;
CREATE POLICY training_notes_authenticated_delete_own
  ON public.training_notes
  FOR DELETE
  TO authenticated
  USING (owner_id = auth.uid());
