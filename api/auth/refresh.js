import { authRequest, makeSession, openSession, readCookie, requireSameOrigin, setSessionCookie, clearSessionCookie } from '../../src/auth-session.mjs';

export default async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  if (request.method !== 'POST') return response.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
  if (!requireSameOrigin(request)) return response.status(403).json({ error: 'ORIGIN_NOT_ALLOWED' });
  try {
    const session = openSession(readCookie(request));
    if (!session?.refresh_token) { clearSessionCookie(response); return response.status(401).json({ error: 'AUTHENTICATION_REQUIRED' }); }
    const { response: upstream, data } = await authRequest('token?grant_type=refresh_token', { refresh_token: session.refresh_token });
    if (!upstream.ok) { clearSessionCookie(response); return response.status(401).json({ error: 'SESSION_EXPIRED' }); }
    const next = makeSession(data);
    setSessionCookie(response, next);
    return response.status(200).json({ ok: true });
  } catch {
    return response.status(503).json({ error: 'AUTH_PROVIDER_UNAVAILABLE' });
  }
}
