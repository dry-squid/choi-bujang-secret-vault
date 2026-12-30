import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { createApprovedStudentAccess } from '../src/approved-student-access.mjs';
import { sealSession } from '../src/auth-session.mjs';
import notices, { createNoticesHandler, CLASS_NOTICES } from '../api/notices.js';
import { createInstructorHandler } from '../api/instructor.js';

const USER_A = '16fd2706-8baf-433b-82eb-8c7fada847da';
const DEVICE_TOKEN = 'approved-device-token-for-notice-tests-012345';
const ENV = {
  AUTH_COOKIE_SECRET: Buffer.alloc(32, 7).toString('base64'),
  SUPABASE_URL: 'https://unit-test.supabase.co',
  SUPABASE_SECRET_KEY: 'test-only-service-key',
};

function responseRecorder() {
  const headers = new Map();
  const response = {
    headers,
    statusCode: null,
    body: null,
    setHeader(name, value) { headers.set(name.toLowerCase(), value); },
    status(code) {
      response.statusCode = code;
      return { json(body) { response.body = body; } };
    },
  };
  return response;
}

function approvedAccess() {
  return async () => ({ ok: true, identity: { kind: 'student', userId: USER_A } });
}

test('approved student access requires a valid session, own registered device and approved DB state', async () => {
  const tokenHash = createHash('sha256').update(DEVICE_TOKEN, 'utf8').digest('hex');
  const filtersSeen = [];
  const verifierCalls = [];
  let deviceStatus = 'approved';
  const access = createApprovedStudentAccess({
    config: { identityProvider: { issuer: 'https://example.supabase.co/auth/v1' } },
    env: ENV,
    loginVerifier: async authorization => {
      verifierCalls.push(authorization);
      return { kind: 'student', userId: USER_A };
    },
    clientFactory: (url, key) => ({
      from(table) {
        assert.equal(table, 'device_registrations');
        const builder = {
          select(columns) { assert.equal(columns, 'id,status'); return builder; },
          eq(column, value) { filtersSeen.push([column, value]); return builder; },
          maybeSingle() { return Promise.resolve({ data: { id: 'device-1', status: deviceStatus }, error: null }); },
        };
        return builder;
      },
    }),
  });

  const noSession = await access({ headers: {} });
  assert.deepEqual(noSession, { ok: false, status: 401, error: 'AUTHENTICATION_REQUIRED' });

  const sealed = sealSession({
    access_token: 'unit-test-access-token',
    refresh_token: 'unit-test-refresh-token',
    expires_at: Math.floor(Date.now() / 1000) + 600,
    user: { id: USER_A, email: 'student@example.test' },
  }, ENV);
  const missingDevice = await access({ headers: { cookie: 'bb_session=' + sealed } });
  assert.deepEqual(missingDevice, { ok: false, status: 403, error: 'DEVICE_NOT_REGISTERED' });

  const approved = await access({
    headers: { cookie: 'bb_session=' + sealed + '; bb_device=' + DEVICE_TOKEN },
  });
  assert.equal(approved.ok, true);
  assert.equal(approved.identity.userId, USER_A);
  assert.equal(verifierCalls.length, 2);
  assert.ok(verifierCalls.every(value => value.startsWith('Bearer ')));
  assert.deepEqual(filtersSeen.slice(0, 2), [['user_id', USER_A], ['token_hash', tokenHash]]);

  deviceStatus = 'pending';
  const pending = await access({
    headers: { cookie: 'bb_session=' + sealed + '; bb_device=' + DEVICE_TOKEN },
  });
  assert.deepEqual(pending, { ok: false, status: 403, error: 'DEVICE_NOT_APPROVED' });

  deviceStatus = 'revoked';
  const revoked = await access({
    headers: { cookie: 'bb_session=' + sealed + '; bb_device=' + DEVICE_TOKEN },
  });
  assert.deepEqual(revoked, { ok: false, status: 403, error: 'DEVICE_REVOKED' });
});

test('notice collection and item routes are authenticated, device-gated and read-only', async () => {
  const collection = createNoticesHandler({ accessResolver: approvedAccess() });
  const listResponse = responseRecorder();
  await collection({ method: 'GET', headers: {} }, listResponse);
  assert.equal(listResponse.statusCode, 200);
  assert.equal(listResponse.headers.get('cache-control'), 'no-store');
  assert.equal(listResponse.headers.get('x-resource-zone'), 'notice');
  assert.deepEqual(listResponse.body, CLASS_NOTICES);

  const itemResponse = responseRecorder();
  await collection({ method: 'GET', query: { id: 'notice-01' }, headers: {} }, itemResponse);
  assert.equal(itemResponse.statusCode, 200);
  assert.equal(itemResponse.body.id, 'notice-01');
  assert.equal(itemResponse.body.zone, 'notice');

  const missingResponse = responseRecorder();
  await collection({ method: 'GET', query: { id: 'notice-99' }, headers: {} }, missingResponse);
  assert.equal(missingResponse.statusCode, 404);

  const invalidResponse = responseRecorder();
  await collection({ method: 'GET', query: { id: 'bad-id' }, headers: {} }, invalidResponse);
  assert.equal(invalidResponse.statusCode, 400);
  assert.equal(invalidResponse.body.error, 'INVALID_NOTICE_ID');

  const writeResponse = responseRecorder();
  await collection({ method: 'POST', headers: {} }, writeResponse);
  assert.equal(writeResponse.statusCode, 403);
  assert.equal(writeResponse.body.error, 'NOTICE_WRITE_FORBIDDEN');

  const unauthenticated = createNoticesHandler({
    accessResolver: async () => ({ ok: false, status: 401, error: 'AUTHENTICATION_REQUIRED' }),
  });
  const denied = responseRecorder();
  await unauthenticated({ method: 'GET', headers: {} }, denied);
  assert.equal(denied.statusCode, 401);
});

test('instructor route denies non-allowlisted students and allows only configured IDs', async () => {
  const handler = createInstructorHandler({ accessResolver: approvedAccess(), env: { INSTRUCTOR_USER_IDS: '' } });
  const denied = responseRecorder();
  await handler({ method: 'GET', headers: {} }, denied);
  assert.equal(denied.statusCode, 403);
  assert.equal(denied.body.error, 'INSTRUCTOR_ROLE_REQUIRED');

  const allowlisted = createInstructorHandler({
    accessResolver: approvedAccess(),
    env: { INSTRUCTOR_USER_IDS: USER_A.toUpperCase() + ',not-a-uuid' },
  });
  const allowed = responseRecorder();
  await allowlisted({ method: 'GET', headers: {} }, allowed);
  assert.equal(allowed.statusCode, 200);
  assert.deepEqual(allowed.body, {
    resourceId: 'instructor:manage',
    zone: 'instructor',
    authorized: true,
  });

  const unsupported = responseRecorder();
  await allowlisted({ method: 'POST', headers: {} }, unsupported);
  assert.equal(unsupported.statusCode, 405);
});

test('default notice endpoint is a real handler export', () => {
  assert.equal(typeof notices, 'function');
});
