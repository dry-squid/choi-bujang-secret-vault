import { createHash } from 'node:crypto';

export const DEVICE_COOKIE_NAME = 'bb_device';

export function readDeviceToken(request) {
  const header = request.headers?.cookie;
  if (typeof header !== 'string') return null;
  const prefix = DEVICE_COOKIE_NAME + '=';
  const pair = header.split(';').map(part => part.trim()).find(part => part.startsWith(prefix));
  if (!pair) return null;
  try {
    const value = decodeURIComponent(pair.slice(prefix.length));
    return /^[A-Za-z0-9_-]{40,100}$/u.test(value) ? value : null;
  } catch {
    return null;
  }
}

export function hashDeviceToken(token) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{40,100}$/u.test(token)) {
    throw new TypeError('invalid_device_token');
  }
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function setDeviceCookie(response, token) {
  response.setHeader('Set-Cookie',
    `${DEVICE_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=31536000`);
}
