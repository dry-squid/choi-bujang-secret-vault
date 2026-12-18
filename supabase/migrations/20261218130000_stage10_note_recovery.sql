-- Stage 10: private, owner-scoped memo snapshots and an append-only restore audit.
-- Run this migration in Supabase SQL Editor. No browser role receives table or RPC access.

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE TABLE IF NOT EXISTS public.training_note_recovery_backups (
  backup_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_note_public_id uuid NOT NULL,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  title text NOT NULL,
  content text NOT NULL,
  content_sha256 text NOT NULL CHECK (content_sha256 ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT training_note_recovery_one_backup_per_note
    UNIQUE (source_note_public_id, owner_id)
);

CREATE INDEX IF NOT EXISTS training_note_recovery_backups_owner_created_idx
  ON public.training_note_recovery_backups (owner_id, created_at DESC);

ALTER TABLE public.training_note_recovery_backups ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.training_note_recovery_backups
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON TABLE public.training_note_recovery_backups TO service_role;

CREATE TABLE IF NOT EXISTS public.training_note_recovery_audit (
  audit_event_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  backup_id uuid NOT NULL REFERENCES public.training_note_recovery_backups(backup_id) ON DELETE RESTRICT,
  source_note_public_id uuid NOT NULL,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  actor_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  action text NOT NULL CHECK (action IN ('restore_inserted', 'restore_updated')),
  before_content_sha256 text
    CHECK (before_content_sha256 IS NULL OR before_content_sha256 ~ '^[0-9a-f]{64}$'),
  after_content_sha256 text NOT NULL CHECK (after_content_sha256 ~ '^[0-9a-f]{64}$'),
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS training_note_recovery_audit_note_idx
  ON public.training_note_recovery_audit (source_note_public_id, owner_id, occurred_at DESC);

ALTER TABLE public.training_note_recovery_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.training_note_recovery_audit
  FROM PUBLIC, anon, authenticated, service_role;
-- No UPDATE or DELETE grant: existing audit history is append-only.
GRANT SELECT, INSERT ON TABLE public.training_note_recovery_audit TO service_role;

CREATE OR REPLACE FUNCTION public.restore_training_note_from_backup(
  p_backup_id uuid,
  p_note_public_id uuid,
  p_owner_id uuid,
  p_actor_user_id uuid,
  p_expected_sha256 text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, extensions
AS $function$
DECLARE
  v_backup public.training_note_recovery_backups%ROWTYPE;
  v_current public.training_notes%ROWTYPE;
  v_backup_sha256 text;
  v_before_sha256 text;
  v_mode text;
  v_audit_event_id uuid := gen_random_uuid();
BEGIN
  IF p_backup_id IS NULL OR p_note_public_id IS NULL OR p_owner_id IS NULL
      OR p_actor_user_id IS NULL OR p_expected_sha256 IS NULL
      OR p_expected_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid_restore_request' USING ERRCODE = '22023';
  END IF;
  IF p_actor_user_id IS DISTINCT FROM p_owner_id THEN
    RAISE EXCEPTION 'actor_owner_mismatch' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_backup
  FROM public.training_note_recovery_backups
  WHERE backup_id = p_backup_id
    AND source_note_public_id = p_note_public_id
    AND owner_id = p_owner_id
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'recovery_backup_not_found' USING ERRCODE = 'P0002';
  END IF;

  v_backup_sha256 := encode(extensions.digest(convert_to(
    v_backup.source_note_public_id::text || E'\n' ||
    v_backup.owner_id::text || E'\n' ||
    v_backup.title || E'\n' ||
    v_backup.content,
    'UTF8'
  ), 'sha256'), 'hex');

  IF v_backup_sha256 <> v_backup.content_sha256
      OR v_backup_sha256 <> p_expected_sha256 THEN
    RAISE EXCEPTION 'recovery_backup_hash_mismatch' USING ERRCODE = '22000';
  END IF;

  SELECT * INTO v_current
  FROM public.training_notes
  WHERE public_id = p_note_public_id
    AND owner_id = p_owner_id
  FOR UPDATE;

  IF FOUND THEN
    v_before_sha256 := encode(extensions.digest(convert_to(
      v_current.public_id::text || E'\n' ||
      v_current.owner_id::text || E'\n' ||
      v_current.title || E'\n' ||
      v_current.content,
      'UTF8'
    ), 'sha256'), 'hex');

    UPDATE public.training_notes
    SET title = v_backup.title,
        content = v_backup.content
    WHERE public_id = p_note_public_id
      AND owner_id = p_owner_id;
    v_mode := 'updated';
  ELSE
    -- Recreate only the backed-up public_id/owner pair. Any conflict rolls back
    -- the transaction and never overwrites another owner's memo.
    INSERT INTO public.training_notes (public_id, owner_id, title, content)
    VALUES (p_note_public_id, p_owner_id, v_backup.title, v_backup.content);
    v_mode := 'inserted';
  END IF;

  INSERT INTO public.training_note_recovery_audit (
    audit_event_id, backup_id, source_note_public_id, owner_id, actor_user_id,
    action, before_content_sha256, after_content_sha256
  ) VALUES (
    v_audit_event_id, p_backup_id, p_note_public_id, p_owner_id, p_actor_user_id,
    CASE WHEN v_mode = 'inserted' THEN 'restore_inserted' ELSE 'restore_updated' END,
    v_before_sha256, v_backup_sha256
  );

  RETURN jsonb_build_object(
    'note_public_id', p_note_public_id,
    'owner_id', p_owner_id,
    'mode', v_mode,
    'content_sha256', v_backup_sha256,
    'audit_event_id', v_audit_event_id
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.restore_training_note_from_backup(uuid, uuid, uuid, uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.restore_training_note_from_backup(uuid, uuid, uuid, uuid, text)
  TO service_role;
