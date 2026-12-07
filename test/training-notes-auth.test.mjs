import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { createTrainingNotesHandler } from '../api/training-notes.js';
import { createLoginVerifier } from '../src/verify-login.mjs';

const config = JSON.parse(await readFile(new URL('../aleph.config.json', import.meta.url), 'utf8'));
const notes = [
  { title: '과제', content: '실습용 가상 과제 기록' },
  { title: '포트폴리오', content: '실습용 가상 포트폴리오 기록' },
  { title: '아침 리추얼', content: '실습용 가상 리추얼 기록' },
  { title: '훈련 행정 자료', content: '실습용 가상 행정 기록' },
];

function createVerifier(claims, verifiedTokens) {
  return createLoginVerifier({
    config,
    supabaseClient: {
      auth: {
        getClaims: async token => {
          verifiedTokens.push(token);
          return { data: { claims }, error: null };
        },
      },
    },
  });
}

function createDatabaseClient(databaseCalls) {
  return {
    from: table => ({
      select: columns => ({
        is: (column, value) => ({
          in: async (titleColumn, titles) => {
            databaseCalls.push({ table, columns, column, value, titleColumn, titles });
            return { data: notes, error: null };
          },
        }),
      }),
    }),
  };
}

function createResponseRecorder() {
  const headers = new Map();
  return {
    headers,
    response: {
      setHeader: (name, value) => headers.set(name.toLowerCase(), value),
      status(code) {
        this.statusCode = code;
        return { json: body => { this.body = body; } };
      },
    },
  };
}

function makeStudentToken(issuer) {
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ iss: issuer })}.test-signature`;
}

function makeClaims() {
  return {
    iss: config.identityProvider.issuer,
    aud: config.identityProvider.audience,
    role: 'authenticated',
    sub: '16fd2706-8baf-433b-82eb-8c7fada847da',
    exp: Math.floor(Date.now() / 1000) + 300,
  };
}

function makeHandler({ loginVerifier, databaseCalls }) {
  return createTrainingNotesHandler({
    env: {
      SUPABASE_URL: 'https://training-project.supabase.co',
      SUPABASE_SECRET_KEY: 'test-only-placeholder',
    },
    loginVerifier,
    clientFactory: () => createDatabaseClient(databaseCalls),
  });
}

test('missing authorization is rejected before verifier or database access', async () => {
  const verifiedTokens = [];
  const databaseCalls = [];
  const handler = makeHandler({
    loginVerifier: createVerifier(makeClaims(), verifiedTokens),
    databaseCalls,
  });
  const recorded = createResponseRecorder();

  await handler({
    method: 'GET',
    headers: {},
    body: { userId: '16fd2706-8baf-433b-82eb-8c7fada847da', role: 'authenticated' },
    query: { userId: '16fd2706-8baf-433b-82eb-8c7fada847da', role: 'authenticated' },
  }, recorded.response);

  assert.equal(recorded.response.statusCode, 401);
  assert.deepEqual(recorded.response.body, { error: 'AUTHENTICATION_REQUIRED' });
  assert.equal(verifiedTokens.length, 0);
  assert.equal(databaseCalls.length, 0);
  assert.equal(recorded.headers.get('cache-control'), 'no-store');
});

test('invalid bearer token is rejected without returning notes', async () => {
  const databaseCalls = [];
  const handler = makeHandler({
    databaseCalls,
  });
  const recorded = createResponseRecorder();

  await handler({ method: 'GET', headers: { authorization: 'Bearer a.b.c' } }, recorded.response);

  assert.equal(recorded.response.statusCode, 401);
  assert.deepEqual(recorded.response.body, { error: 'INVALID_AUTHORIZATION' });
  assert.equal(databaseCalls.length, 0);
});

test('verified Supabase student claims authorize notes; request userId and role are ignored', async () => {
  const token = makeStudentToken(config.identityProvider.issuer);
  const verifiedTokens = [];
  const databaseCalls = [];
  const handler = makeHandler({
    loginVerifier: createVerifier(makeClaims(), verifiedTokens),
    databaseCalls,
  });
  const recorded = createResponseRecorder();

  await handler({
    method: 'GET',
    headers: { authorization: `Bearer ${token}` },
    body: { userId: 'attacker-controlled', role: 'admin' },
    query: { userId: 'attacker-controlled', role: 'admin' },
  }, recorded.response);

  assert.equal(recorded.response.statusCode, 200);
  assert.deepEqual(recorded.response.body.notes, notes);
  assert.deepEqual(verifiedTokens, [token]);
  assert.equal(databaseCalls.length, 1);
});
