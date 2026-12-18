import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { createLoginVerifier } from '../../src/verify-login.mjs';
import config from '../../aleph.config.json' with { type: 'json' };
import { openSession, readCookie, requireSameOrigin } from '../../src/auth-session.mjs';
import { hashDeviceToken, readDeviceToken, setDeviceCookie } from '../../src/device-registration.mjs';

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

export function createDeviceRegistrationHandler({
  clientFactory = createClient,
  env = process.env,
  loginVerifier,
} = {}) {
  let verifyLogin = loginVerifier;
  return async function handler(request, response) {
    response.setHeader('Cache-Control', 'no-store');
    if (request.method !== 'POST') {
      return response.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
    }
    if (!requireSameOrigin(request)) {
      return response.status(403).json({ error: 'ORIGIN_NOT_ALLOWED' });
    }

    const session = openSession(readCookie(request), env);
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
    if (identity?.kind !== 'student' || !/^[0-9a-f-]{36}$/iu.test(identity.userId ?? '')) {
      return response.status(401).json({ error: 'INVALID_AUTHORIZATION' });
    }

    if (!isSupabaseUrl(env.SUPABASE_URL)
        || typeof env.SUPABASE_SECRET_KEY !== 'string'
        || !env.SUPABASE_SECRET_KEY.trim()
        || env.SUPABASE_SECRET_KEY !== env.SUPABASE_SECRET_KEY.trim()) {
      return response.status(503).json({ error: 'DATABASE_NOT_CONFIGURED' });
    }

    let supabase;
    try {
      supabase = clientFactory(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
        auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
      });
    } catch {
      return response.status(502).json({ error: 'DEVICE_REGISTRATION_UNAVAILABLE' });
    }

    try {
      let token = readDeviceToken(request);
      let createdToken = !token;
      if (!token) token = randomBytes(32).toString('base64url');
      const tokenHash = hashDeviceToken(token);

      let query = supabase.from('device_registrations')
        .select('id,status,created_at')
        .eq('user_id', identity.userId)
        .eq('token_hash', tokenHash);
      let { data, error } = await query.maybeSingle();
      if (error) {
        return response.status(502).json({ error: 'DEVICE_REGISTRATION_UNAVAILABLE' });
      }

      if (data?.status === 'revoked') {
        token = randomBytes(32).toString('base64url');
        createdToken = true;
        const replacementHash = hashDeviceToken(token);
        const inserted = await supabase.from('device_registrations')
          .insert({
            user_id: identity.userId,
            token_hash: replacementHash,
            status: 'pending',
            device_label: String(request.headers?.['user-agent'] ?? 'Web browser').slice(0, 160),
          })
          .select('id,status,created_at')
          .single();
        data = inserted.data;
        error = inserted.error;
      } else if (!data) {
        const inserted = await supabase.from('device_registrations')
          .insert({
            user_id: identity.userId,
            token_hash: tokenHash,
            status: 'pending',
            device_label: String(request.headers?.['user-agent'] ?? 'Web browser').slice(0, 160),
          })
          .select('id,status,created_at')
          .single();
        data = inserted.data;
        error = inserted.error;
      }
      // A browser can retain a device cookie after switching accounts. Since
      // token_hash is globally unique, that token may belong to another user:
      // the scoped lookup returns no row, while the insert returns 23505.
      // Rotate the browser token once rather than failing device registration.
      if (error?.code === '23505') {
        token = randomBytes(32).toString('base64url');
        createdToken = true;
        const replacementHash = hashDeviceToken(token);
        const retried = await supabase.from('device_registrations')
          .insert({
            user_id: identity.userId,
            token_hash: replacementHash,
            status: 'pending',
            device_label: String(request.headers?.['user-agent'] ?? 'Web browser').slice(0, 160),
          })
          .select('id,status,created_at')
          .single();
        data = retried.data;
        error = retried.error;
      }

      if (error || !data) {
        return response.status(502).json({ error: 'DEVICE_REGISTRATION_UNAVAILABLE' });
      }

      if (createdToken) setDeviceCookie(response, token);
      return response.status(200).json({
        deviceId: data.id,
        status: data.status,
        createdAt: data.created_at,
      });
    } catch {
      return response.status(502).json({ error: 'DEVICE_REGISTRATION_UNAVAILABLE' });
    }
  };
}

export default createDeviceRegistrationHandler();
