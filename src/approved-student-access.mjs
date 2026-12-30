import { createClient } from '@supabase/supabase-js';
import { createLoginVerifier } from './verify-login.mjs';
import { authRequest, clearSessionCookie, makeSession, openSession, readCookie, setSessionCookie } from './auth-session.mjs';
import { hashDeviceToken, readDeviceToken } from './device-registration.mjs';
import configDefault from '../aleph.config.json' with { type: 'json' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

function validSupabaseUrl(value) {
  if (typeof value !== 'string' || value !== value.trim()) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password
      && url.pathname === '/' && !url.search && !url.hash;
  } catch {
    return false;
  }
}

/**
 * Resolves a signed-in student whose current device is approved.
 * The helper never trusts a browser-supplied user ID, role, or device status.
 */
export function createApprovedStudentAccess({
  config = configDefault,
  env = process.env,
  clientFactory = createClient,
  loginVerifier,
} = {}) {
  let verifyLogin = loginVerifier;

  return async function resolveApprovedStudent(request, response) {
    let session = null;
    try {
      session = openSession(readCookie(request), env);
    } catch {
      return { ok: false, status: 503, error: 'AUTH_SESSION_UNAVAILABLE' };
    }

    if (session && session.expires_at <= Math.floor(Date.now() / 1000) + 60) {
      try {
        const refreshed = await authRequest('token?grant_type=refresh_token', {
          refresh_token: session.refresh_token,
        }, env);
        if (!refreshed.response.ok) {
          clearSessionCookie(response);
          return { ok: false, status: 401, error: 'SESSION_EXPIRED' };
        }
        session = makeSession(refreshed.data);
        setSessionCookie(response, session, env);
      } catch {
        return { ok: false, status: 503, error: 'AUTH_PROVIDER_UNAVAILABLE' };
      }
    }

    const authorization = request.headers?.authorization
      || (session?.access_token ? 'Bearer ' + session.access_token : '');
    if (!authorization) {
      return { ok: false, status: 401, error: 'AUTHENTICATION_REQUIRED' };
    }

    let identity;
    try {
      verifyLogin ??= createLoginVerifier({
        config,
        supabaseSecretKey: env.SUPABASE_SECRET_KEY,
      });
      identity = await verifyLogin(authorization);
    } catch {
      return { ok: false, status: 503, error: 'LOGIN_VERIFICATION_UNAVAILABLE' };
    }
    if (identity?.kind !== 'student' || !UUID.test(identity.userId ?? '')) {
      return { ok: false, status: 401, error: 'INVALID_AUTHORIZATION' };
    }
    const userId = identity.userId.toLowerCase();

    let deviceToken;
    try {
      deviceToken = readDeviceToken(request);
    } catch {
      return { ok: false, status: 403, error: 'DEVICE_NOT_REGISTERED' };
    }
    if (!deviceToken) {
      return { ok: false, status: 403, error: 'DEVICE_NOT_REGISTERED' };
    }

    if (!validSupabaseUrl(env.SUPABASE_URL)
        || typeof env.SUPABASE_SECRET_KEY !== 'string'
        || !env.SUPABASE_SECRET_KEY.trim()
        || env.SUPABASE_SECRET_KEY !== env.SUPABASE_SECRET_KEY.trim()) {
      return { ok: false, status: 503, error: 'DATABASE_NOT_CONFIGURED' };
    }

    let supabase;
    try {
      supabase = clientFactory(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
        auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
      });
    } catch {
      return { ok: false, status: 502, error: 'DEVICE_STATUS_UNAVAILABLE' };
    }

    try {
      const deviceResult = await supabase.from('device_registrations')
        .select('id,status')
        .eq('user_id', userId)
        .eq('token_hash', hashDeviceToken(deviceToken))
        .maybeSingle();
      if (deviceResult.error) {
        return { ok: false, status: 502, error: 'DEVICE_STATUS_UNAVAILABLE' };
      }
      if (!deviceResult.data || deviceResult.data.status !== 'approved') {
        return {
          ok: false,
          status: 403,
          error: deviceResult.data?.status === 'revoked' ? 'DEVICE_REVOKED' : 'DEVICE_NOT_APPROVED',
        };
      }
    } catch {
      return { ok: false, status: 502, error: 'DEVICE_STATUS_UNAVAILABLE' };
    }

    return { ok: true, identity: { ...identity, userId } };
  };
}
