-- Stage 5: deny direct table access to browser-facing database roles.
-- Keep the existing service_role grants for the authenticated server function.
REVOKE ALL PRIVILEGES ON TABLE public.training_notes
  FROM PUBLIC, anon, authenticated;
