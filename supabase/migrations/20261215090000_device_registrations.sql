-- Stage 6: browser device approval gate for the server-side notes API.
CREATE TABLE IF NOT EXISTS public.device_registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  device_label text NOT NULL DEFAULT 'Web browser',
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'revoked')),
  created_at timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz,
  revoked_at timestamptz,
  CONSTRAINT device_registrations_token_hash_format
    CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT device_registrations_approval_state
    CHECK (
      (status = 'pending' AND approved_at IS NULL AND revoked_at IS NULL)
      OR (status = 'approved' AND approved_at IS NOT NULL AND revoked_at IS NULL)
      OR (status = 'revoked' AND revoked_at IS NOT NULL)
    )
);

CREATE INDEX IF NOT EXISTS device_registrations_user_status_idx
  ON public.device_registrations (user_id, status, created_at DESC);

ALTER TABLE public.device_registrations ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE public.device_registrations
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.device_registrations TO service_role;
