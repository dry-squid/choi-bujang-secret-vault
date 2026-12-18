import { createClient } from '@supabase/supabase-js';
import { createLoginVerifier } from '../src/verify-login.mjs';
import config from '../aleph.config.json' with { type: 'json' };
import {
  authRequest, clearSessionCookie, makeSession, openSession, readCookie,
  requireSameOrigin, setSessionCookie,
} from '../src/auth-session.mjs';
import { hashDeviceToken, readDeviceToken } from '../src/device-registration.mjs';
import { verifyTrainingNoteBackup } from '../src/note-recovery.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

function isSupabaseUrl(value) {
  if (typeof value !== 'string' || value !== value.trim()) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password
      && url.pathname === '/' && !url.search && !url.hash;
  } catch {
    return false;
  }
}

export function createRestoreTrainingNoteHandler({
  clientFactory = createClient,
  env = process.env,
  loginVerifier,
} = {}) {
  let verifyLogin = loginVerifier;
  return async function handler(request, response) {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');

    if (request.method !== 'POST') {
      response.setHeader('Allow', 'POST');
      return response.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
    }
    if (!requireSameOrigin(request)) {
      return response.status(403).json({ error: 'ORIGIN_NOT_ALLOWED' });
    }
    if (request.body != null
        && (!request.body || typeof request.body !== 'object'
          || Array.isArray(request.body) || Object.keys(request.body).length !== 0)) {
      return response.status(400).json({ error: 'RESTORE_BODY_NOT_ALLOWED' });
    }

    const notePublicId = request.query?.id;
    if (typeof notePublicId !== 'string' || !UUID.test(notePublicId)) {
      return response.status(400).json({ error: 'INVALID_NOTE_ID' });
    }

    let session = openSession(readCookie(request), env);
    if (session && session.expires_at <= Math.floor(Date.now() / 1000) + 60) {
      try {
        const refreshed = await authRequest('token?grant_type=refresh_token',
          { refresh_token: session.refresh_token }, env);
        if (!refreshed.response.ok) {
          clearSessionCookie(response);
          return response.status(401).json({ error: 'SESSION_EXPIRED' });
        }
        session = makeSession(refreshed.data);
        setSessionCookie(response, session, env);
      } catch {
        return response.status(503).json({ error: 'AUTH_PROVIDER_UNAVAILABLE' });
      }
    }

    const authorization = session?.access_token
      ? `Bearer ${session.access_token}`
      : request.headers?.authorization;
    if (typeof authorization !== 'string' || !authorization) {
      return response.status(401).json({ error: 'AUTHENTICATION_REQUIRED' });
    }

    let identity;
    try {
      verifyLogin ??= createLoginVerifier({
        config,
        supabaseSecretKey: env.SUPABASE_SECRET_KEY,
      });
      identity = await verifyLogin(authorization);
    } catch {
      return response.status(503).json({ error: 'LOGIN_VERIFICATION_UNAVAILABLE' });
    }
    if (identity?.kind !== 'student' || !UUID.test(identity.userId ?? '')) {
      return response.status(401).json({ error: 'INVALID_AUTHORIZATION' });
    }

    const deviceToken = readDeviceToken(request);
    if (!deviceToken) return response.status(403).json({ error: 'DEVICE_NOT_REGISTERED' });

    if (!isSupabaseUrl(env.SUPABASE_URL)
        || typeof env.SUPABASE_SECRET_KEY !== 'string'
        || !env.SUPABASE_SECRET_KEY.trim()
        || env.SUPABASE_SECRET_KEY !== env.SUPABASE_SECRET_KEY.trim()) {
      return response.status(503).json({ error: 'DATABASE_NOT_CONFIGURED' });
    }

    let supabase;
    try {
      // Service-role access is used only after student and approved-device verification.
      supabase = clientFactory(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
        auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
      });
    } catch {
      return response.status(502).json({ error: 'RECOVERY_UNAVAILABLE' });
    }

    try {
      const deviceResult = await supabase.from('device_registrations')
        .select('id,status')
        .eq('user_id', identity.userId)
        .eq('token_hash', hashDeviceToken(deviceToken))
        .maybeSingle();
      if (deviceResult.error) {
        return response.status(502).json({ error: 'DEVICE_STATUS_UNAVAILABLE' });
      }
      if (!deviceResult.data || deviceResult.data.status !== 'approved') {
        return response.status(403).json({
          error: deviceResult.data?.status === 'revoked'
            ? 'DEVICE_REVOKED'
            : 'DEVICE_NOT_APPROVED',
        });
      }

      const backupResult = await supabase.from('training_note_recovery_backups')
        .select('backup_id,source_note_public_id,owner_id,title,content,content_sha256,created_at')
        .eq('source_note_public_id', notePublicId)
        .eq('owner_id', identity.userId)
        .maybeSingle();
      if (backupResult.error) {
        return response.status(502).json({ error: 'RECOVERY_BACKUP_UNAVAILABLE' });
      }
      if (!backupResult.data) {
        // A note owned by another account is indistinguishable from a missing backup.
        return response.status(404).json({ error: 'RECOVERY_BACKUP_NOT_FOUND' });
      }

      let verifiedHash;
      try {
        verifiedHash = verifyTrainingNoteBackup(backupResult.data, {
          notePublicId,
          ownerId: identity.userId,
        });
      } catch (error) {
        return response.status(409).json({
          error: error.message === 'recovery_backup_identity_mismatch'
            ? 'RECOVERY_BACKUP_IDENTITY_MISMATCH'
            : 'RECOVERY_BACKUP_INTEGRITY_FAILED',
        });
      }

      // One database function performs the single-note restore and append-only audit
      // insert in one transaction. It cannot restore a different owner or note ID.
      const restored = await supabase.rpc('restore_training_note_from_backup', {
        p_backup_id: backupResult.data.backup_id,
        p_note_public_id: notePublicId,
        p_owner_id: identity.userId,
        p_actor_user_id: identity.userId,
        p_expected_sha256: verifiedHash,
      });
      if (restored.error) {
        if (restored.error.code === 'P0002') {
          return response.status(404).json({ error: 'NOTE_OR_BACKUP_NOT_FOUND' });
        }
        if (restored.error.code === '23505') {
          return response.status(409).json({ error: 'RESTORE_CONFLICT' });
        }
        if (restored.error.message?.includes('recovery_backup_hash_mismatch')) {
          return response.status(409).json({ error: 'RECOVERY_BACKUP_INTEGRITY_FAILED' });
        }
        if (restored.error.message?.includes('actor_owner_mismatch')) {
          return response.status(403).json({ error: 'RESTORE_OWNER_MISMATCH' });
        }
        return response.status(502).json({ error: 'RECOVERY_UNAVAILABLE' });
      }
      const result = restored.data;
      if (!result || result.note_public_id !== notePublicId
          || result.owner_id !== identity.userId
          || result.content_sha256 !== verifiedHash
          || typeof result.audit_event_id !== 'string') {
        return response.status(502).json({ error: 'RECOVERY_RESULT_INVALID' });
      }
      return response.status(200).json({
        id: result.note_public_id,
        restored: true,
        mode: result.mode,
        contentSha256: result.content_sha256,
        auditEventId: result.audit_event_id,
      });
    } catch {
      return response.status(502).json({ error: 'RECOVERY_UNAVAILABLE' });
    }
  };
}

export default createRestoreTrainingNoteHandler();
