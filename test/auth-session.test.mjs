import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clearSessionCookie, openSession, readCookie, requireSameOrigin, sealSession, setSessionCookie } from '../src/auth-session.mjs';

const env = { AUTH_COOKIE_SECRET: Buffer.alloc(32, 7).toString('base64') };
const session = {
  access_token: 'access-token-test',
  refresh_token: 'refresh-token-test',
  expires_at: 1900000000,
  user: { id: '16fd2706-8baf-433b-82eb-8c7fada847da', email: 'student@example.invalid' },
};

test('세션 쿠키는 AES-GCM 암호문으로 왕복한다', () => {
  const sealed = sealSession(session, env);
  assert.notEqual(sealed, JSON.stringify(session));
  assert.deepEqual(openSession(sealed, env), session);
});

test('변조되거나 다른 키로 암호화된 세션은 거부한다', () => {
  const sealed = sealSession(session, env);
  const parts = sealed.split('.');
  parts[2] = (parts[2][0] === 'A' ? 'B' : 'A') + parts[2].slice(1);
  const tampered = parts.join('.');
  assert.equal(openSession(tampered, env), null);
  assert.equal(openSession(sealed, { AUTH_COOKIE_SECRET: Buffer.alloc(32, 8).toString('base64') }), null);
});

test('세션 쿠키는 HttpOnly Secure SameSite=Lax이며 삭제 시 만료한다', () => {
  const headers = new Map();
  const response = { setHeader: (name, value) => headers.set(name, value) };
  setSessionCookie(response, session, env);
  assert.match(headers.get('Set-Cookie'), /HttpOnly; Secure; SameSite=Lax/u);
  const request = { headers: { cookie: headers.get('Set-Cookie').split(';')[0] } };
  assert.deepEqual(openSession(readCookie(request), env), session);
  clearSessionCookie(response);
  assert.match(headers.get('Set-Cookie'), /Max-Age=0/u);
});

test('쿠키 기반 변경 요청은 HTTPS same-origin만 통과한다', () => {
  assert.equal(requireSameOrigin({ headers: { origin: 'https://example.vercel.app', host: 'example.vercel.app' } }), true);
  assert.equal(requireSameOrigin({ headers: { origin: 'https://attacker.invalid', host: 'example.vercel.app' } }), false);
  assert.equal(requireSameOrigin({ headers: { origin: 'http://example.vercel.app', host: 'example.vercel.app' } }), false);
  assert.equal(requireSameOrigin({ headers: { host: 'example.vercel.app' } }), false);
});
