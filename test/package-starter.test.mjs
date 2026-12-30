import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';

const baseline = JSON.parse(await readFile(new URL('../package/baseline-functions.json', import.meta.url)));

test('Vercel applies nosniff to every route without adding CSP', async () => {
  const config = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
  assert.deepEqual(config.headers, [{
    source: '/(.*)',
    headers: [{ key: 'X-Content-Type-Options', value: 'nosniff' }],
  }]);
  assert.deepEqual(config.rewrites, [
    {
      source: '/api/training-notes/:id/restore',
      destination: '/api/training-notes-restore?id=:id',
    },
    {
      source: '/api/training-notes/:id',
      destination: '/api/training-notes?id=:id',
    },
  ]);
});

test('패키징 함수 기준표는 시작 틀의 실제 API와 일치한다', async () => {
  const actual = (await readdir(new URL('../api/', import.meta.url)))
    .filter(name => /\.(?:m?js|ts)$/u.test(name))
    .map(name => join('api', name).replaceAll('\\', '/')).sort();
  assert.equal(baseline.version, 1);
  assert.equal(baseline.starter, 'ChoiTimo/aleph-defense-starter');
  assert.deepEqual(baseline.functions, []);
  assert.deepEqual(baseline.allowedNew, ['api/ai.js', 'api/threat-intel.js', 'api/training-notes.js', 'api/training-notes-restore.js']);
  assert.deepEqual(actual, [...baseline.functions, ...baseline.allowedNew, 'api/instructor.js', 'api/notices.js', 'api/war-room.js'].sort());
  const noticesRoute = await readFile(new URL('../api/notices.js', import.meta.url), 'utf8');
  assert.match(noticesRoute, /export default createNoticesHandler\(\)/u);
  assert.match(noticesRoute, /request\.query\?\.id/u);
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

test('3단계 migration은 owner-scoped CRUD와 server-only 테이블 권한을 준비한다', async () => {
  const migration = await readFile(
    new URL('../supabase/migrations/20261207210000_secure_training_notes_crud.sql', import.meta.url),
    'utf8',
  );
  assert.match(migration, /ADD COLUMN IF NOT EXISTS public_id uuid/u);
  assert.match(migration, /CREATE UNIQUE INDEX IF NOT EXISTS training_notes_owner_title_key\s+ON public\.training_notes \(owner_id, title\)/u);
  assert.match(migration, /ALTER TABLE public\.training_notes ENABLE ROW LEVEL SECURITY;/u);
  assert.match(migration, /GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public\.training_notes TO service_role;/u);
  assert.match(migration, /GRANT USAGE, SELECT ON SEQUENCE public\.training_notes_id_seq TO service_role;/u);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.training_note_bootstrap/u);
  assert.match(migration, /ALTER TABLE public\.training_note_bootstrap ENABLE ROW LEVEL SECURITY;/u);
  assert.match(migration, /GRANT SELECT, INSERT ON TABLE public\.training_note_bootstrap TO service_role;/u);
  assert.doesNotMatch(migration, /GRANT\s+[^;]*\bTO\s+(?:PUBLIC|anon|authenticated)\b/iu);
});

test('4단계 migration은 training_notes에 authenticated owner-scoped CRUD만 허용한다', async () => {
  const migration = await readFile(
    new URL('../supabase/migrations/20261208210000_authenticated_training_notes_rls.sql', import.meta.url),
    'utf8',
  );
  assert.match(migration, /ALTER TABLE public\.training_notes ENABLE ROW LEVEL SECURITY;/u);
  assert.match(
    migration,
    /REVOKE ALL PRIVILEGES ON TABLE public\.training_notes\s+FROM PUBLIC, anon, authenticated;/u,
  );
  assert.match(
    migration,
    /GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public\.training_notes TO authenticated;/u,
  );
  assert.match(migration, /FOR SELECT\s+TO authenticated\s+USING \(owner_id = auth\.uid\(\)\)/u);
  assert.match(migration, /FOR INSERT\s+TO authenticated\s+WITH CHECK \(owner_id = auth\.uid\(\)\)/u);
  assert.match(
    migration,
    /FOR UPDATE\s+TO authenticated\s+USING \(owner_id = auth\.uid\(\)\)\s+WITH CHECK \(owner_id = auth\.uid\(\)\)/u,
  );
  assert.match(migration, /FOR DELETE\s+TO authenticated\s+USING \(owner_id = auth\.uid\(\)\)/u);
  assert.doesNotMatch(migration, /\bservice_role\b|training_note_bootstrap/iu);
});

test('5단계 migration은 training_notes의 PUBLIC·anon·authenticated 직접 권한만 회수한다', async () => {
  const migration = await readFile(
    new URL('../supabase/migrations/20261214090000_revoke_training_notes_client_access.sql', import.meta.url),
    'utf8',
  );
  assert.equal(
    migration.replace(/\r\n/gu, '\n').trim(),
    [
      '-- Stage 5: deny direct table access to browser-facing database roles.',
      '-- Keep the existing service_role grants for the authenticated server function.',
      'REVOKE ALL PRIVILEGES ON TABLE public.training_notes',
      '  FROM PUBLIC, anon, authenticated;',
    ].join('\n'),
  );
  assert.doesNotMatch(migration, /\b(?:GRANT|DROP|ALTER)\b|\btraining_note_bootstrap\b/iu);
});

test('기존 sequence migration은 authenticated에 identity sequence USAGE만 부여한다', async () => {
  const migration = await readFile(
    new URL('../supabase/migrations/20261208220000_authenticated_training_notes_sequence_usage.sql', import.meta.url),
    'utf8',
  );
  assert.equal(
    migration.trim(),
    'GRANT USAGE ON SEQUENCE public.training_notes_id_seq TO authenticated;',
  );
});

test('bootstrap migration은 초기화 테이블을 만들고 service_role에만 SELECT·INSERT를 부여한다', async () => {
  const migration = await readFile(
    new URL('../supabase/migrations/20261208230000_training_note_bootstrap.sql', import.meta.url),
    'utf8',
  );
  assert.equal(
    migration.replace(/\r\n/gu, '\n').trim(),
    [
      'CREATE TABLE IF NOT EXISTS public.training_note_bootstrap (',
      '  owner_id uuid PRIMARY KEY,',
      '  initialized_at timestamptz NOT NULL DEFAULT now()',
      ');',
      '',
      'ALTER TABLE public.training_note_bootstrap ENABLE ROW LEVEL SECURITY;',
      '',
      'REVOKE ALL PRIVILEGES ON TABLE public.training_note_bootstrap',
      '  FROM PUBLIC, anon, authenticated, service_role;',
      'GRANT SELECT, INSERT ON TABLE public.training_note_bootstrap TO service_role;',
    ].join('\n'),
  );
});

test('후속 migration은 public_id를 보완하고 유일성을 보장한다', async () => {
  const migration = await readFile(
    new URL('../supabase/migrations/20261208233000_training_notes_public_id_repair.sql', import.meta.url),
    'utf8',
  );
  assert.equal(
    migration.replace(/\r\n/gu, '\n').trim(),
    [
      'ALTER TABLE public.training_notes',
      '  ADD COLUMN IF NOT EXISTS public_id uuid;',
      '',
      'UPDATE public.training_notes',
      'SET public_id = gen_random_uuid()',
      'WHERE public_id IS NULL;',
      '',
      'ALTER TABLE public.training_notes',
      '  ALTER COLUMN public_id SET DEFAULT gen_random_uuid(),',
      '  ALTER COLUMN public_id SET NOT NULL;',
      '',
      'CREATE UNIQUE INDEX IF NOT EXISTS training_notes_public_id_key',
      '  ON public.training_notes (public_id);',
    ].join('\n'),
  );
});

test('twelfth-stage config retains identity and all existing routes while completing the war room', async () => {
  const config = JSON.parse(await readFile(new URL('../aleph.config.json', import.meta.url), 'utf8'));
  assert.equal(config.step, 12);
  assert.equal(config.identityProvider.issuer, 'https://ameazrqagbqeahbxeaou.supabase.co/auth/v1');
  assert.equal(config.originalApiUrl, 'https://ameazrqagbqeahbxeaou.supabase.co/rest/v1/training_notes');
  assert.deepEqual(config.allowedRoutes, [
    { method: 'GET', path: '/api/training-notes' },
    { method: 'POST', path: '/api/training-notes' },
    { method: 'GET', path: '/api/training-notes/:id' },
    { method: 'PUT', path: '/api/training-notes/:id' },
    { method: 'DELETE', path: '/api/training-notes/:id' },
    { method: 'POST', path: '/api/auth/login' },
    { method: 'GET', path: '/api/auth/session' },
    { method: 'POST', path: '/api/auth/refresh' },
    { method: 'POST', path: '/api/auth/logout' },
    { method: 'POST', path: '/api/device/register' },
    { method: 'POST', path: '/api/training-notes/:id/restore' },
    { method: 'GET', path: '/api/notices' },
    { method: 'GET', path: '/api/notices/:id' },
    { method: 'GET', path: '/api/instructor' },
  ]);
  assert.equal(config.restoreRoute, '/api/training-notes/:id/restore');
});

test('P7 시작 틀 안내는 실제 빌드 조건과 새 배포 시험에 맞는다', async () => {
  const readme = await readFile(new URL('../package/README.md', import.meta.url), 'utf8');
  const selfCheck = await readFile(new URL('../package/SELF-CHECK.md', import.meta.url), 'utf8');
  assert.match(readme, /새 Vercel 프로젝트/u);
  assert.match(readme, /Vercel이 제공하는 저장소·커밋·배포 URL 정보/u);
  assert.doesNotMatch(readme, /npm start/u);
  assert.match(selfCheck, /P7-3\.png/u);
});

test('Stage 10 recovery migration limits backup access and keeps audit rows append-only', async () => {
  const migration = await readFile(
    new URL('../supabase/migrations/20261218130000_stage10_note_recovery.sql', import.meta.url),
    'utf8',
  );
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.training_note_recovery_backups/u);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.training_note_recovery_audit/u);
  assert.match(migration, /ALTER TABLE public\.training_note_recovery_backups ENABLE ROW LEVEL SECURITY/u);
  assert.match(migration, /ALTER TABLE public\.training_note_recovery_audit ENABLE ROW LEVEL SECURITY/u);
  assert.match(migration, /GRANT SELECT, INSERT ON TABLE public\.training_note_recovery_backups TO service_role/u);
  assert.match(migration, /GRANT SELECT, INSERT ON TABLE public\.training_note_recovery_audit TO service_role/u);
  assert.match(migration, /SECURITY DEFINER/u);
  assert.match(migration, /p_actor_user_id IS DISTINCT FROM p_owner_id/u);
  assert.match(migration, /v_backup_sha256 <> v_backup\.content_sha256/u);
  assert.match(migration, /INSERT INTO public\.training_note_recovery_audit/u);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.restore_training_note_from_backup[\s\S]*TO service_role/u);
  assert.doesNotMatch(migration, /GRANT\s+[^;]*\bTO\s+(?:PUBLIC|anon|authenticated)\b/iu);
});
