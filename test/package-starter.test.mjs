import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { createTrainingNotesHandler } from '../api/training-notes.js';

const baseline = JSON.parse(await readFile(new URL('../package/baseline-functions.json', import.meta.url)));

test('Vercel applies nosniff to every route without adding CSP', async () => {
  const config = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
  const appConfig = JSON.parse(await readFile(new URL('../aleph.config.json', import.meta.url), 'utf8'));
  assert.deepEqual(config.headers, [{
    source: '/(.*)',
    headers: [{ key: 'X-Content-Type-Options', value: 'nosniff' }],
  }]);
  assert.deepEqual(appConfig.allowedRoutes, [
    'GET /api/training-notes',
    'POST /api/training-notes',
    'GET /api/training-notes/:id',
    'PUT /api/training-notes/:id',
    'DELETE /api/training-notes/:id',
  ]);
});

test('패키징 함수 기준표는 시작 틀의 실제 API와 일치한다', async () => {
  const apiRoot = new URL('../api/', import.meta.url);
  const actual = [];
  for (const entry of await readdir(apiRoot, { withFileTypes: true })) {
    if (entry.isFile() && /\.(?:m?js|ts)$/u.test(entry.name)) {
      actual.push(join('api', entry.name).replaceAll('\\', '/'));
    }
    if (entry.isDirectory()) {
      for (const nested of await readdir(new URL(`../api/${entry.name}/`, import.meta.url), {
        withFileTypes: true,
      })) {
        if (nested.isFile() && /\.(?:m?js|ts)$/u.test(nested.name)) {
          actual.push(join('api', entry.name, nested.name).replaceAll('\\', '/'));
        }
      }
    }
  }
  actual.sort();
  assert.equal(baseline.version, 1);
  assert.equal(baseline.starter, 'ChoiTimo/aleph-defense-starter');
  assert.deepEqual(baseline.functions, []);
  assert.deepEqual(baseline.allowedNew, [
    'api/ai.js',
    'api/threat-intel.js',
    'api/training-notes.js',
    'api/training-notes/[id].js',
  ]);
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

test('학습 자료 CRUD는 비로그인·토큰 검증 실패 시 DB를 조회하지 않고 거부한다', async () => {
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
    { method: 'POST', headers: {}, body: { title: '무로그인', body: '저장 금지' } },
    { method: 'GET', query: { id: 'b0a80111-1111-4111-8111-111111111111' }, headers: {} },
    {
      method: 'PUT',
      query: { id: 'b0a80111-1111-4111-8111-111111111111' },
      headers: {},
      body: { title: '무로그인', body: '수정 금지' },
    },
    { method: 'DELETE', query: { id: 'b0a80111-1111-4111-8111-111111111111' }, headers: {} },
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
    { statusCode: 401, body: { error: 'AUTHENTICATION_REQUIRED' }, cacheControl: 'no-store' },
    { statusCode: 401, body: { error: 'AUTHENTICATION_REQUIRED' }, cacheControl: 'no-store' },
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

test('A 사용자의 목록 GET은 서버가 확인한 owner_id로 필터링한다', async () => {
  const userId = 'c0a80111-1111-4111-8111-111111111111';
  const noteId = 'b0a80111-1111-4111-8111-111111111111';
  const filters = [];
  const handler = createTrainingNotesHandler({
    env: { SUPABASE_URL: 'https://ameazrqagbqeahbxeaou.supabase.co', SUPABASE_SECRET_KEY: 'test-only-placeholder' },
    loginVerifier: async authorization =>
      authorization === 'Bearer valid-a-token' ? { kind: 'student', userId } : null,
    clientFactory: () => ({
      from: table => {
        assert.equal(table, 'training_notes');
        const query = {
          select: columns => {
            assert.equal(columns, 'public_id,title,content');
            return query;
          },
          eq: (column, value) => {
            filters.push({ column, value });
            return query;
          },
          order: async (column, options) => {
            assert.equal(column, 'created_at');
            assert.deepEqual(options, { ascending: false });
            return {
              data: [{ public_id: noteId, title: 'A 메모', content: '가상 본문' }],
              error: null,
            };
          },
        };
        return query;
      },
    }),
  });
  let statusCode;
  let body;
  await handler({
    method: 'GET',
    headers: { authorization: 'Bearer valid-a-token' },
    body: { userId: 'untrusted-user', role: 'admin' },
  }, {
    setHeader: () => {},
    status: code => {
      statusCode = code;
      return { json: value => { body = value; } };
    },
  });

  assert.equal(statusCode, 200);
  assert.deepEqual(body, [{ id: noteId, title: 'A 메모', body: '가상 본문' }]);
  assert.deepEqual(filters, [{ column: 'owner_id', value: userId }]);
});

test('한 건 GET은 서버가 확인한 소유자에게만 {id,title,body}를 반환한다', async () => {
  const userId = 'c0a80111-1111-4111-8111-111111111111';
  const noteId = 'b0a80111-1111-4111-8111-111111111111';
  const filters = [];
  const handler = createTrainingNotesHandler({
    env: { SUPABASE_URL: 'https://ameazrqagbqeahbxeaou.supabase.co', SUPABASE_SECRET_KEY: 'test-only-placeholder' },
    loginVerifier: async () => ({ kind: 'student', userId }),
    clientFactory: () => ({
      from: () => {
        const query = {
          select: columns => {
            assert.equal(columns, 'public_id,title,content');
            return query;
          },
          eq: (column, value) => { filters.push({ column, value }); return query; },
          maybeSingle: async () => ({
            data: { public_id: noteId, title: 'A 메모', content: '가상 본문' },
            error: null,
          }),
        };
        return query;
      },
    }),
  });
  let statusCode;
  let body;
  await handler({
    method: 'GET',
    query: { id: noteId },
    headers: { authorization: 'Bearer valid-a-token' },
  }, {
    setHeader: () => {},
    status: code => {
      statusCode = code;
      return { json: value => { body = value; } };
    },
  });

  assert.equal(statusCode, 200);
  assert.deepEqual(body, { id: noteId, title: 'A 메모', body: '가상 본문' });
  assert.deepEqual(filters, [
    { column: 'public_id', value: noteId },
    { column: 'owner_id', value: userId },
  ]);
});

test('POST는 UUID를 만들고 검증된 사용자 ID를 owner_id로 저장한다', async () => {
  const userId = 'c0a80111-1111-4111-8111-111111111111';
  let inserted;
  const handler = createTrainingNotesHandler({
    env: { SUPABASE_URL: 'https://ameazrqagbqeahbxeaou.supabase.co', SUPABASE_SECRET_KEY: 'test-only-placeholder' },
    loginVerifier: async () => ({ kind: 'student', userId }),
    clientFactory: () => ({
      from: () => {
        const query = {
          insert: value => { inserted = value; return query; },
          select: () => query,
          single: async () => ({ data: { public_id: inserted.public_id }, error: null }),
        };
        return query;
      },
    }),
  });
  let statusCode;
  let body;
  await handler({
    method: 'POST',
    headers: { authorization: 'Bearer valid-a-token' },
    body: { title: '내 가상 기록', body: '연습용 본문', owner_id: 'untrusted-owner' },
  }, {
    setHeader: () => {},
    status: code => {
      statusCode = code;
      return { json: value => { body = value; } };
    },
  });

  assert.equal(statusCode, 201);
  assert.match(body.id, /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/iu);
  assert.deepEqual(inserted, {
    public_id: body.id,
    owner_id: userId,
    title: '내 가상 기록',
    content: '연습용 본문',
  });
});

test('PUT은 메모 소유자만 수정하고 다른 사용자의 ID에는 404를 돌려준다', async () => {
  const userA = 'c0a80111-1111-4111-8111-111111111111';
  const userB = 'd0a80111-1111-4111-8111-111111111111';
  const noteId = 'b0a80111-1111-4111-8111-111111111111';
  const ownerFilters = [];
  const handler = createTrainingNotesHandler({
    env: { SUPABASE_URL: 'https://ameazrqagbqeahbxeaou.supabase.co', SUPABASE_SECRET_KEY: 'test-only-placeholder' },
    loginVerifier: async authorization => ({
      kind: 'student',
      userId: authorization === 'Bearer user-a' ? userA : userB,
    }),
    clientFactory: () => ({
      from: () => {
        const filters = [];
        const query = {
          update: values => { assert.deepEqual(values, { title: '수정된 제목', content: '수정된 본문' }); return query; },
          eq: (column, value) => { filters.push({ column, value }); return query; },
          select: () => query,
          maybeSingle: async () => {
            ownerFilters.push(...filters.filter(filter => filter.column === 'owner_id'));
            if (filters.some(filter => filter.column === 'owner_id' && filter.value === userB)) {
              return { data: null, error: null };
            }
            return {
              data: { public_id: noteId, title: '수정된 제목', content: '수정된 본문' },
              error: null,
            };
          },
        };
        return query;
      },
    }),
  });

  for (const [authorization, expectedStatus, expectedBody] of [
    ['Bearer user-a', 200, { id: noteId, title: '수정된 제목', body: '수정된 본문' }],
    ['Bearer user-b', 404, { error: 'NOTE_NOT_FOUND' }],
  ]) {
    let statusCode;
    let body;
    await handler({
      method: 'PUT',
      query: { id: noteId },
      headers: { authorization },
      body: { title: '수정된 제목', body: '수정된 본문' },
    }, {
      setHeader: () => {},
      status: code => {
        statusCode = code;
        return { json: value => { body = value; } };
      },
    });
    assert.equal(statusCode, expectedStatus);
    assert.deepEqual(body, expectedBody);
  }
  assert.deepEqual(ownerFilters, [{ column: 'owner_id', value: userA }, { column: 'owner_id', value: userB }]);
});

test('DELETE는 소유한 메모만 삭제하고 이후 GET은 404를 반환한다', async () => {
  const userId = 'c0a80111-1111-4111-8111-111111111111';
  const noteId = 'b0a80111-1111-4111-8111-111111111111';
  let exists = true;
  const handler = createTrainingNotesHandler({
    env: { SUPABASE_URL: 'https://ameazrqagbqeahbxeaou.supabase.co', SUPABASE_SECRET_KEY: 'test-only-placeholder' },
    loginVerifier: async () => ({ kind: 'student', userId }),
    clientFactory: () => ({
      from: () => {
        let action = 'get';
        const filters = [];
        const query = {
          select: () => query,
          delete: () => { action = 'delete'; return query; },
          eq: (column, value) => { filters.push({ column, value }); return query; },
          maybeSingle: async () => {
            if (!filters.some(filter => filter.column === 'owner_id' && filter.value === userId)) {
              return { data: null, error: null };
            }
            if (action === 'delete' && exists) {
              exists = false;
              return { data: { public_id: noteId }, error: null };
            }
            return { data: null, error: null };
          },
        };
        return query;
      },
    }),
  });

  for (const [method, expectedStatus, expectedBody] of [
    ['DELETE', 200, { id: noteId }],
    ['GET', 404, { error: 'NOTE_NOT_FOUND' }],
  ]) {
    let statusCode;
    let body;
    await handler({
      method,
      query: { id: noteId },
      headers: { authorization: 'Bearer valid-a-token' },
    }, {
      setHeader: () => {},
      status: code => {
        statusCode = code;
        return { json: value => { body = value; } };
      },
    });
    assert.equal(statusCode, expectedStatus);
    assert.deepEqual(body, expectedBody);
  }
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

test('사용자 메모 migration은 UUID ID와 service_role CRUD 권한을 준비한다', async () => {
  const migration = await readFile(
    new URL('../supabase/migrations/20261207170000_add_owned_training_note_ids.sql', import.meta.url),
    'utf8',
  );
  assert.match(migration, /ADD COLUMN IF NOT EXISTS public_id uuid/u);
  assert.match(migration, /DROP CONSTRAINT IF EXISTS training_notes_title_key/u);
  assert.match(
    migration,
    /GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public\.training_notes TO service_role;/u,
  );
  assert.match(
    migration,
    /REVOKE ALL PRIVILEGES ON SEQUENCE public\.training_notes_id_seq\s+FROM PUBLIC, anon, authenticated, service_role;/u,
  );
  assert.match(migration, /GRANT USAGE, SELECT ON SEQUENCE public\.training_notes_id_seq TO service_role;/u);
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
