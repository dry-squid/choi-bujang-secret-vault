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
  try {
    const { response: upstream, data } = await authRequest('token?grant_type=password', { email, password });
    if (!upstream.ok) return response.status(upstream.status === 400 || upstream.status === 401 ? 401 : 502)
      .json({ error: upstream.status === 400 || upstream.status === 401 ? 'INVALID_CREDENTIALS' : 'AUTH_PROVIDER_UNAVAILABLE' });
    const session = makeSession(data);
    setSessionCookie(response, session);
    return response.status(200).json({ user: publicUser(data.user) });
  } catch {
    return response.status(503).json({ error: 'AUTH_NOT_CONFIGURED' });
  }
}
