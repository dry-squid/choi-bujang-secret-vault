import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import config from '../aleph.config.json' with { type: 'json' };

export const COOKIE_NAME = 'bb_session';
const COOKIE_MAX_AGE = 60 * 60 * 24 * 7;

function keyFromEnv(env) {
  const value = env.AUTH_COOKIE_SECRET;
  if (typeof value !== 'string' || !value.trim() || value !== value.trim()) throw new Error('AUTH_COOKIE_NOT_CONFIGURED');
  const key = Buffer.from(value, 'base64');
  if (key.length !== 32 || key.toString('base64') !== value) throw new Error('AUTH_COOKIE_NOT_CONFIGURED');
  return key;
}

export function sealSession(session, env = process.env) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyFromEnv(env), iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(session), 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), ciphertext].map(part => part.toString('base64url')).join('.');
}

export function openSession(value, env = process.env) {
  if (typeof value !== 'string' || value.length > 12000) return null;
  try {
    const parts = value.split('.');
    if (parts.length !== 3) return null;
    const [iv, tag, ciphertext] = parts.map(part => Buffer.from(part, 'base64url'));
    if (iv.length !== 12 || tag.length !== 16 || !ciphertext.length) return null;
    const decipher = createDecipheriv('aes-256-gcm', keyFromEnv(env), iv);
    decipher.setAuthTag(tag);
    const session = JSON.parse(Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8'));
    if (typeof session.access_token !== 'string' || typeof session.refresh_token !== 'string'
        || !Number.isSafeInteger(session.expires_at)) return null;
    return session;
  } catch { return null; }
}

export function readCookie(request) {
  const header = request.headers?.cookie;
  if (typeof header !== 'string') return null;
  const pair = header.split(';').map(part => part.trim()).find(part => part.startsWith(COOKIE_NAME + '='));
  return pair ? decodeURIComponent(pair.slice(COOKIE_NAME.length + 1)) : null;
}

export function setSessionCookie(response, session, env = process.env) {
  const value = sealSession(session, env);
  response.setHeader('Set-Cookie', `${COOKIE_NAME}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${COOKIE_MAX_AGE}`);
}

export function clearSessionCookie(response) {
  response.setHeader('Set-Cookie', `${COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);
}

export function requireSameOrigin(request) {
  const origin = request.headers?.origin;
  const host = request.headers?.host;
  if (typeof origin !== 'string' || typeof host !== 'string') return false;
  try {
    const parsed = new URL(origin);
    return parsed.protocol === 'https:' && parsed.host.toLowerCase() === host.toLowerCase();
  } catch { return false; }
}

export function supabaseSettings(env = process.env) {
  const url = env.SUPABASE_URL;
  const key = env.SUPABASE_PUBLISHABLE_KEY;
  if (typeof url !== 'string' || typeof key !== 'string' || !url.trim() || !key.trim()
      || url !== url.trim() || key !== key.trim()) throw new Error('AUTH_NOT_CONFIGURED');
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || parsed.pathname !== '/' || parsed.search || parsed.hash) {
    throw new Error('AUTH_NOT_CONFIGURED');
  }
  keyFromEnv(env);
  return { url: parsed.origin, key };
}

export async function authRequest(path, body, env = process.env, accessToken = null) {
  const { url, key } = supabaseSettings(env);
  const response = await fetch(`${url}/auth/v1/${path}`, {
    method: 'POST',
    headers: { apikey: key, 'content-type': 'application/json', ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}) },
    body: JSON.stringify(body),
    cache: 'no-store',
  });
  let data = {};
  try { data = await response.json(); } catch { /* non-JSON upstream response */ }
  return { response, data };
}

export function publicUser(user) {
  if (!user || typeof user.id !== 'string') return null;
  return { id: user.id, email: typeof user.email === 'string' ? user.email : null };
}

export function makeSession(data) {
  if (typeof data?.access_token !== 'string' || typeof data?.refresh_token !== 'string'
      || !Number.isFinite(data.expires_in) || !data.user) throw new Error('INVALID_AUTH_RESPONSE');
  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: Math.floor(Date.now() / 1000 + data.expires_in),
    user: publicUser(data.user),
  };
}
