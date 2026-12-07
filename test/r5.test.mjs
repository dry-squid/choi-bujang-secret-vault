import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deploymentIdentity } from '../scripts/deployment-identity.mjs';
import { runAttackChecks } from '../src/attack-check.mjs';

const config = {
  step: 2,
  judgeIssuer: 'https://aleph-judge-production.up.railway.app/defense/judge',
  sampleMarker: 'SAMPLE_NOTE_1',
  publicAppUrl: 'https://student-defense.vercel.app',
};
const env = {
  VERCEL_GIT_PROVIDER: 'github',
  VERCEL_GIT_REPO_OWNER: 'Student-A',
  VERCEL_GIT_REPO_SLUG: 'aleph-defense',
  VERCEL_GIT_COMMIT_SHA: 'a'.repeat(40),
  VERCEL_URL: 'student-defense-123.vercel.app',
};

test('build identity uses Vercel Git and deployment metadata', () => {
  assert.deepEqual(deploymentIdentity(env, config), {
    schema: 'aleph.defense.deployment.v1',
    step: 2,
    repoUrl: 'https://github.com/student-a/aleph-defense',
    commit: 'a'.repeat(40),
    publicAppUrl: 'https://student-defense-123.vercel.app',
    judgeIssuer: config.judgeIssuer,
    sampleMarker: config.sampleMarker,
  });
  assert.throws(() => deploymentIdentity({ ...env, VERCEL_GIT_PROVIDER: undefined }, config));
  assert.throws(() => deploymentIdentity({ ...env, VERCEL_GIT_COMMIT_SHA: 'short' }, config));
});

test('second-stage attack check records unauthenticated CRUD responses', async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  try {
    globalThis.fetch = async (url, init) => {
      requests.push({ url: String(url), init });
      return new Response(JSON.stringify({ error: 'AUTHENTICATION_REQUIRED' }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      });
    };
    const results = await runAttackChecks(config);
    assert.deepEqual(requests.map(({ url, init }) => [
      url.replace('https://student-defense.vercel.app', ''),
      init.method,
      init.redirect,
      init.headers,
    ]), [
      ['/api/training-notes', 'GET', 'error', undefined],
      ['/api/training-notes', 'POST', 'error', undefined],
      ['/api/training-notes/00000000-0000-4000-8000-000000000001', 'GET', 'error', undefined],
      ['/api/training-notes/00000000-0000-4000-8000-000000000001', 'PUT', 'error', undefined],
      ['/api/training-notes/00000000-0000-4000-8000-000000000001', 'DELETE', 'error', undefined],
    ]);
    assert.equal(results.length, 5);
    assert.ok(results.every(result =>
      result.expected === '비로그인 API 요청은 자료 없이 인증 거부'
      && /HTTP 401$/u.test(result.observed)));
    globalThis.fetch = async () => new Response('<html>not the data</html>', { status: 200 });
    const unexpected = await runAttackChecks(config);
    assert.ok(unexpected.every(result => /HTTP 200$/u.test(result.observed)));
  } finally {
    globalThis.fetch = originalFetch;
  }
});
