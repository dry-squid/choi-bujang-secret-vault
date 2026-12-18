import { createLoginVerifier } from '../src/verify-login.mjs';
import { openSession, readCookie } from '../src/auth-session.mjs';
import config from '../aleph.config.json' with { type: 'json' };
import { buildWarRoomReport } from '../src/war-room.mjs';

let verifier;
function getVerifier() {
  verifier ??= createLoginVerifier({
    config,
    supabaseSecretKey: process.env.SUPABASE_SECRET_KEY,
  });
  return verifier;
}

export default async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    return response.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
  }
  let session;
  try { session = openSession(readCookie(request)); }
  catch { return response.status(503).json({ error: 'AUTH_SESSION_UNAVAILABLE' }); }
  const authorization = request.headers?.authorization
    || (session?.access_token ? 'Bearer ' + session.access_token : '');
  if (!authorization) return response.status(401).json({ error: 'AUTHENTICATION_REQUIRED' });
  try {
    const identity = await getVerifier()(authorization);
    if (identity?.kind !== 'student') return response.status(401).json({ error: 'INVALID_AUTHORIZATION' });
    const report = await buildWarRoomReport();
    return response.status(200).json(report);
  } catch {
    return response.status(503).json({ error: 'WAR_ROOM_UNAVAILABLE' });
  }
}
