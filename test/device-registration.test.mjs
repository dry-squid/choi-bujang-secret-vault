import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import {
  hashDeviceToken,
  readDeviceToken,
  setDeviceCookie,
} from '../src/device-registration.mjs';

test('device tokens are hashed deterministically and never stored as plaintext', () => {
  const token = randomBytes(32).toString('base64url');
  const hash = hashDeviceToken(token);
  assert.match(hash, /^[0-9a-f]{64}$/u);
  assert.notEqual(hash, token);
  assert.equal(hashDeviceToken(token), hash);
});

test('device cookie reader accepts only the server token format', () => {
  const token = randomBytes(32).toString('base64url');
  assert.equal(readDeviceToken({ headers: { cookie: `other=x; bb_device=${token}` } }), token);
  assert.equal(readDeviceToken({ headers: { cookie: 'bb_device=short' } }), null);
  assert.equal(readDeviceToken({ headers: {} }), null);
});

test('device cookie is HttpOnly, Secure, SameSite=Lax and one-year scoped', () => {
  const token = randomBytes(32).toString('base64url');
  let cookie;
  setDeviceCookie({ setHeader: (name, value) => { if (name === 'Set-Cookie') cookie = value; } }, token);
  assert.match(cookie, /^bb_device=/u);
  assert.match(cookie, /; HttpOnly;/u);
  assert.match(cookie, /; Secure;/u);
  assert.match(cookie, /; SameSite=Lax;/u);
  assert.match(cookie, /; Max-Age=31536000$/u);
});
