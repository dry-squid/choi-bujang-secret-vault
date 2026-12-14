import { authRequest, makeSession, publicUser, requireSameOrigin, setSessionCookie } from '../../src/auth-session.mjs';

export default async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  if (request.method !== 'POST') return response.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
  if (!requireSameOrigin(request)) return response.status(403).json({ error: 'ORIGIN_NOT_ALLOWED' });
  const email = request.body?.email;
  const password = request.body?.password;
  if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
    return response.status(400).json({ error: 'INVALID_LOGIN' });
  }

  let upstream;
  let data;
  try {
    ({ response: upstream, data } = await authRequest('token?grant_type=password', { email, password }));
  } catch (error) {
    const code = error?.message === 'AUTH_COOKIE_NOT_CONFIGURED'
      ? 'AUTH_COOKIE_NOT_CONFIGURED'
      : error?.message === 'AUTH_NOT_CONFIGURED'
        ? 'AUTH_PROVIDER_SETTINGS_NOT_CONFIGURED'
        : 'AUTH_PROVIDER_REQUEST_FAILED';
    console.error('[auth/login] request failed', {
      code,
      errorName: typeof error?.name === 'string' ? error.name : 'UnknownError',
    });
    return response.status(503).json({
      error: code === 'AUTH_PROVIDER_REQUEST_FAILED' ? 'AUTH_PROVIDER_UNAVAILABLE' : 'AUTH_NOT_CONFIGURED',
    });
  }

  if (!upstream.ok) return response.status(upstream.status === 400 || upstream.status === 401 ? 401 : 502)
    .json({ error: upstream.status === 400 || upstream.status === 401 ? 'INVALID_CREDENTIALS' : 'AUTH_PROVIDER_UNAVAILABLE' });

  try {
    const session = makeSession(data);
    setSessionCookie(response, session);
    return response.status(200).json({ user: publicUser(data.user) });
  } catch (error) {
    const code = error?.message === 'INVALID_AUTH_RESPONSE'
      ? 'INVALID_AUTH_RESPONSE'
      : error?.message === 'AUTH_COOKIE_NOT_CONFIGURED'
        ? 'AUTH_COOKIE_NOT_CONFIGURED'
        : 'AUTH_SESSION_CREATION_FAILED';
    console.error('[auth/login] session creation failed', {
      code,
      errorName: typeof error?.name === 'string' ? error.name : 'UnknownError',
    });
    return response.status(503).json({ error: 'AUTH_NOT_CONFIGURED' });
  }
}
