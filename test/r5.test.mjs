import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deploymentIdentity } from '../scripts/deployment-identity.mjs';
import { runAttackChecks } from '../src/attack-check.mjs';

const config = {
  step: 3,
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
    step: 3,
    repoUrl: 'https://github.com/student-a/aleph-defense',
    commit: 'a'.repeat(40),
    publicAppUrl: 'https://student-defense-123.vercel.app',
    judgeIssuer: config.judgeIssuer,
    sampleMarker: config.sampleMarker,
  });
  assert.throws(() => deploymentIdentity({ ...env, VERCEL_GIT_PROVIDER: undefined }, config));
  assert.throws(() => deploymentIdentity({ ...env, VERCEL_GIT_COMMIT_SHA: 'short' }, config));
});

test('build identity accepts steps four and five and rejects unsupported steps', () => {
  assert.equal(deploymentIdentity(env, { ...config, step: 4 }).step, 4);
  assert.equal(deploymentIdentity(env, { ...config, step: 5 }).step, 5);
  assert.throws(() => deploymentIdentity(env, { ...config, step: 1 }));
});

test('third-stage attack check makes a real local request and records only its observed response', async () => {
  const [result] = await runAttackChecks(config);
  assert.equal(result.attackId, 'anonymous_training_notes_read');
  assert.equal(result.expected, '로컬 비로그인 API가 메모 없이 HTTP 401로 거부');
  assert.equal(result.observed, 'HTTP 401 body={"error":"AUTHENTICATION_REQUIRED"}');
});

test('fourth-stage attack check makes a real local request and records only its observed response', async () => {
  const [result] = await runAttackChecks({ ...config, step: 4 });
  assert.equal(result.attackId, 'anonymous_training_notes_read');
  assert.equal(result.expected, '로컬 비로그인 API가 메모 없이 HTTP 401로 거부');
  assert.equal(result.observed, 'HTTP 401 body={"error":"AUTHENTICATION_REQUIRED"}');
});

test('fifth-stage attack check keeps the anonymous local API denial check', async () => {
  const [result] = await runAttackChecks({ ...config, step: 5 });
  assert.equal(result.attackId, 'anonymous_training_notes_read');
  assert.equal(result.expected, '로컬 비로그인 API가 메모 없이 HTTP 401로 거부');
  assert.equal(result.observed, 'HTTP 401 body={"error":"AUTHENTICATION_REQUIRED"}');
});
