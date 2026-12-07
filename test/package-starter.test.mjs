import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { createTrainingNotesHandler } from '../api/training-notes.js';

const baseline = JSON.parse(await readFile(new URL('../package/baseline-functions.json', import.meta.url)));

test('Vercel applies nosniff to every route without adding CSP', async () => {
  const config = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
  assert.deepEqual(config.headers, [{
    source: '/(.*)',
    headers: [{ key: 'X-Content-Type-Options', value: 'nosniff' }],
  }]);
});

test('패키징 함수 기준표는 시작 틀의 실제 API와 일치한다', async () => {
  const actual = (await readdir(new URL('../api/', import.meta.url)))
    .filter(name => /\.(?:m?js|ts)$/u.test(name))
    .map(name => join('api', name).replaceAll('\\', '/')).sort();
  assert.equal(baseline.version, 1);
  assert.equal(baseline.starter, 'ChoiTimo/aleph-defense-starter');
  assert.deepEqual(baseline.functions, []);
  assert.deepEqual(baseline.allowedNew, ['api/ai.js', 'api/threat-intel.js', 'api/training-notes.js']);
  assert.deepEqual(actual, [...baseline.functions, ...baseline.allowedNew].sort());
});

test('미구현 서버 뼈대는 성공이나 로그인 통과로 가장하지 않는다', async () => {
  for (const name of ['ai', 'threat-intel']) {
    const { default: handler } = await import(`../api/${name}.js`);
    const headers = new Map();
    let status;
    let body;
    handler({}, {
      setHeader: (key, value) => headers.set(key.toLowerCase(), value),
      status: value => { status = value; return { json: value => { body = value; } }; },
    });
    assert.equal(status, 501);
    assert.equal(headers.get('cache-control'), 'no-store');
    assert.match(body.error, /NOT_IMPLEMENTED$/u);
  }
});

test('학습 자료 API는 토큰 검증 실패 시 DB를 조회하지 않고 거부한다', async () => {
  const databaseCalls = [];
  const verifierCalls = [];
  const handler = createTrainingNotesHandler({
    env: { SUPABASE_URL: 'https://ameazrqagbqeahbxeaou.supabase.co', SUPABASE_SECRET_KEY: 'test-only-placeholder' },
    loginVerifier: async authorization => {
      verifierCalls.push(authorization);
      if (authorization === 'Bearer verified-judge-token') {
        return { kind: 'judge', userId: 'verified-judge' };
      }
      if (authorization === 'Bearer verifier-error-token') {
        throw new Error('test verifier failure');
      }
      return null;
    },
    clientFactory: () => {
      databaseCalls.push('called');
      throw new Error('database must not be queried for anonymous requests');
    },
  });
  const responses = [];
  for (const request of [
    { method: 'GET', headers: {} },
    {
      method: 'GET',
      headers: { authorization: 'Bearer invalid-test-token' },
      body: { userId: 'untrusted-user', role: 'admin' },
    },
    { method: 'GET', headers: { authorization: 'Bearer verified-judge-token' } },
    { method: 'GET', headers: { authorization: 'Bearer verifier-error-token' } },
  ]) {
    const headers = new Map();
    let statusCode;
    let body;
    await handler(request, {
      setHeader: (name, value) => headers.set(name.toLowerCase(), value),
      status: code => {
        statusCode = code;
        return { json: value => { body = value; } };
      },
    });
    responses.push({ statusCode, body, cacheControl: headers.get('cache-control') });
  }

  assert.deepEqual(responses, [
    { statusCode: 401, body: { error: 'AUTHENTICATION_REQUIRED' }, cacheControl: 'no-store' },
    { statusCode: 401, body: { error: 'AUTHENTICATION_REQUIRED' }, cacheControl: 'no-store' },
    { statusCode: 403, body: { error: 'STUDENT_LOGIN_REQUIRED' }, cacheControl: 'no-store' },
    { statusCode: 503, body: { error: 'AUTH_VERIFICATION_UNAVAILABLE' }, cacheControl: 'no-store' },
  ]);
  assert.deepEqual(verifierCalls, [
    'Bearer invalid-test-token',
    'Bearer verified-judge-token',
    'Bearer verifier-error-token',
  ]);
  assert.deepEqual(databaseCalls, []);
});

test('검증된 Supabase 학생 세션에만 허용된 가상 메모를 반환한다', async () => {
  const migration = await readFile(
    new URL('../supabase/migrations/20261207120700_move_training_notes.sql', import.meta.url),
    'utf8',
  );
  const seededNotes = [...migration.matchAll(/\(NULL, '([^']+)', '([^']+)'\)/gu)]
    .map(([, title, content]) => ({ title, content }));
  assert.equal(seededNotes.length, 4);

  const calls = [];
  const handler = createTrainingNotesHandler({
    env: { SUPABASE_URL: 'https://ameazrqagbqeahbxeaou.supabase.co', SUPABASE_SECRET_KEY: 'test-only-placeholder' },
    loginVerifier: async authorization =>
      authorization === 'Bearer valid-test-token' ? { kind: 'student', userId: 'verified-user' } : null,
    clientFactory: (url, key, options) => {
      calls.push({ url, key, options });
      return {
        from: table => {
          calls.push({ table });
          return {
            select: columns => {
              calls.push({ columns });
              return {
                is: (column, value) => {
                  calls.push({ column, value });
                  return {
                    in: (titleColumn, titles) => {
                      calls.push({ titleColumn, titles });
                      return Promise.resolve({
                        data: [...seededNotes, { title: 'other', content: 'not virtual' }],
                        error: null,
                      });
                    },
                  };
                },
              };
            },
          };
        },
      };
    },
  });
  const headers = new Map();
  let statusCode;
  let body;
  await handler({ method: 'GET', headers: { authorization: 'Bearer valid-test-token' } }, {
    setHeader: (name, value) => headers.set(name.toLowerCase(), value),
    status: code => {
      statusCode = code;
      return { json: value => { body = value; } };
    },
  });

  assert.equal(statusCode, 200);
  assert.equal(headers.get('cache-control'), 'no-store');
  assert.deepEqual(body.notes, seededNotes);
  assert.deepEqual(calls.slice(1, 4), [
    { table: 'training_notes' },
    { columns: 'title,content' },
    { column: 'owner_id', value: null },
  ]);
  assert.equal(calls[0].url, 'https://ameazrqagbqeahbxeaou.supabase.co');
  assert.equal(calls[0].key, 'test-only-placeholder');
});

test('자료 migration은 RLS를 유지하고 service_role에만 SELECT를 부여한다', async () => {
  const migration = await readFile(
    new URL('../supabase/migrations/20261207150000_grant_training_notes_service_role.sql', import.meta.url),
    'utf8',
  );
  assert.match(migration, /ALTER TABLE public\.training_notes ENABLE ROW LEVEL SECURITY;/u);
  assert.match(
    migration,
    /REVOKE ALL PRIVILEGES ON TABLE public\.training_notes\s+FROM PUBLIC, anon, authenticated, service_role;/u,
  );
  assert.match(migration, /GRANT SELECT ON TABLE public\.training_notes TO service_role;/u);
  assert.doesNotMatch(migration, /GRANT\s+[^;]*\bTO\s+(?:PUBLIC|anon|authenticated)\b/iu);
});

test('P7 시작 틀 안내는 실제 빌드 조건과 새 배포 시험에 맞는다', async () => {
  const readme = await readFile(new URL('../package/README.md', import.meta.url), 'utf8');
  const selfCheck = await readFile(new URL('../package/SELF-CHECK.md', import.meta.url), 'utf8');
  assert.match(readme, /새 Vercel 프로젝트/u);
  assert.match(readme, /Vercel이 제공하는 저장소·커밋·배포 URL 정보/u);
  assert.doesNotMatch(readme, /npm start/u);
  assert.match(selfCheck, /P7-3\.png/u);
});
