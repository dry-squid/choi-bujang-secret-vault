import { authRequest, clearSessionCookie, openSession, readCookie, requireSameOrigin } from '../../src/auth-session.mjs';

export default async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  if (request.method !== 'POST') return response.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
  if (!requireSameOrigin(request)) return response.status(403).json({ error: 'ORIGIN_NOT_ALLOWED' });
  const session = openSession(readCookie(request));
  clearSessionCookie(response);
  if (session?.access_token) {
    try { await authRequest('logout', {}, process.env, session.access_token); } catch { /* local cookie is still revoked */ }
  }
  return response.status(200).json({ ok: true });
}
