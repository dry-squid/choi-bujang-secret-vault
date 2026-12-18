import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { createLoginVerifier } from '../src/verify-login.mjs';
import { openSession, readCookie } from '../src/auth-session.mjs';
import { hashDeviceToken, readDeviceToken } from '../src/device-registration.mjs';
import config from '../aleph.config.json' with { type: 'json' };
import { buildWarRoomReport } from '../src/war-room.mjs';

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

function isUuid(value) {
  return typeof value === 'string'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(value);
}

export function createWarRoomHandler({
  clientFactory = createClient,
  env = process.env,
  loginVerifier,
  reportBuilder = buildWarRoomReport,
} = {}) {
  let verifyLogin = loginVerifier;

  return async function handler(request, response) {
    const requestId = randomUUID();
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('X-Request-ID', requestId);

    const reply = (status, body) => response.status(status).json({ ...body, requestId });
    if (request.method !== 'GET') {
      response.setHeader('Allow', 'GET');
      return reply(405, { error: 'METHOD_NOT_ALLOWED' });
    }

    let session;
    try {
      session = openSession(readCookie(request), env);
    } catch {
      return reply(503, { error: 'AUTH_SESSION_UNAVAILABLE' });
    }
    const authorization = request.headers?.authorization
      || (session?.access_token ? 'Bearer ' + session.access_token : '');
    if (!authorization) return reply(401, { error: 'AUTHENTICATION_REQUIRED' });

    let identity;
    try {
      verifyLogin ??= createLoginVerifier({
        config,
        supabaseSecretKey: env.SUPABASE_SECRET_KEY,
      });
      identity = await verifyLogin(authorization);
    } catch {
      return reply(503, { error: 'LOGIN_VERIFICATION_UNAVAILABLE' });
    }
    if (identity?.kind !== 'student' || !isUuid(identity.userId)) {
      return reply(401, { error: 'INVALID_AUTHORIZATION' });
    }

    const deviceToken = readDeviceToken(request);
    if (!deviceToken) return reply(403, { error: 'DEVICE_NOT_REGISTERED' });
    if (!isSupabaseUrl(env.SUPABASE_URL)
        || typeof env.SUPABASE_SECRET_KEY !== 'string'
        || !env.SUPABASE_SECRET_KEY.trim()
        || env.SUPABASE_SECRET_KEY !== env.SUPABASE_SECRET_KEY.trim()) {
      return reply(503, { error: 'DATABASE_NOT_CONFIGURED' });
    }

    let supabase;
    try {
      supabase = clientFactory(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
        auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
      });
    } catch {
      return reply(502, { error: 'DEVICE_STATUS_UNAVAILABLE' });
    }

    try {
      const deviceResult = await supabase.from('device_registrations')
        .select('id,status')
        .eq('user_id', identity.userId)
        .eq('token_hash', hashDeviceToken(deviceToken))
        .maybeSingle();
      if (deviceResult.error) return reply(502, { error: 'DEVICE_STATUS_UNAVAILABLE' });
      if (!deviceResult.data || deviceResult.data.status !== 'approved') {
        return reply(403, {
          error: deviceResult.data?.status === 'revoked' ? 'DEVICE_REVOKED' : 'DEVICE_NOT_APPROVED',
        });
      }

      const report = await reportBuilder();
      return response.status(200).json({ ...report, requestId });
    } catch {
      return reply(503, { error: 'WAR_ROOM_UNAVAILABLE' });
    }
  };
}

export default createWarRoomHandler();
