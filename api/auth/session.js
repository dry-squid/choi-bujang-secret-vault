import { authRequest, makeSession, openSession, publicUser, readCookie, setSessionCookie, clearSessionCookie } from '../../src/auth-session.mjs';

export default async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  if (request.method !== 'GET') return response.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
  try {
    const session = openSession(readCookie(request));
    if (!session) { clearSessionCookie(response); return response.status(401).json({ error: 'AUTHENTICATION_REQUIRED' }); }
    const { url, key } = (await import('../../src/auth-session.mjs')).supabaseSettings();
    let userResponse = await fetch(`${url}/auth/v1/user`, {
      headers: { apikey: key, authorization: `Bearer ${session.access_token}` }, cache: 'no-store',
    });
    let user = userResponse.ok ? await userResponse.json() : null;
    if (!userResponse.ok && session.refresh_token) {
      const refreshed = await authRequest('token?grant_type=refresh_token', { refresh_token: session.refresh_token });
      if (refreshed.response.ok) {
        const next = makeSession(refreshed.data);
        setSessionCookie(response, next);
        user = refreshed.data.user;
      }
    }
    if (!user) { clearSessionCookie(response); return response.status(401).json({ error: 'SESSION_EXPIRED' }); }
    return response.status(200).json({ user: publicUser(user) });
  } catch {
    return response.status(503).json({ error: 'AUTH_PROVIDER_UNAVAILABLE' });
  }
}
