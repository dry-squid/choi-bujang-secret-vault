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
    schema: 'aleph.defense.deployment.v1', step: 3,
    repoUrl: 'https://github.com/student-a/aleph-defense', commit: 'a'.repeat(40),
    publicAppUrl: 'https://student-defense-123.vercel.app', judgeIssuer: config.judgeIssuer,
    sampleMarker: config.sampleMarker,
  });
  assert.throws(() => deploymentIdentity({ ...env, VERCEL_GIT_PROVIDER: undefined }, config));
  assert.throws(() => deploymentIdentity({ ...env, VERCEL_GIT_COMMIT_SHA: 'short' }, config));
});

test('build identity accepts steps four through ten and rejects unsupported steps', () => {
  for (const step of [4, 5, 6, 7, 8, 9, 10]) assert.equal(deploymentIdentity(env, { ...config, step }).step, step);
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

test('sixth-stage attack check preserves device rules and reports virtual anomaly fixtures', async () => {
  const results = await runAttackChecks({ ...config, step: 6 });
  assert.deepEqual(results.map(result => result.attackId), [
    'registered_device_normal_request', 'registered_device_stage11_neutral_request',
    'unregistered_device_virtual_request',
    'missing_device_registration_request', 'composite_anomaly_fixture', 'region_only_fixture',
    'missing_behavior_fixture', 'missing_region_fixture', 'missing_network_fixture',
    'missing_hour_fixture', 'missing_signals_fixture', 'untrusted_signal_source_fixture',
    'spoofed_client_header_fixture', 'anonymous_training_notes_read',
  ]);
  assert.equal(results.find(result => result.attackId === 'registered_device_normal_request')?.observed,
    '가상 판정 pass allow/approved');
  assert.equal(results.find(result => result.attackId === 'unregistered_device_virtual_request')?.observed,
    '가상 판정 pass deny/device_not_registered');
  assert.equal(results.find(result => result.attackId === 'composite_anomaly_fixture')?.observed,
    '가상 판정 pass step_up/step_up_required');
  assert.equal(results.find(result => result.attackId === 'region_only_fixture')?.observed,
    '가상 판정 pass allow/approved');
  assert.equal(results.find(result => result.attackId === 'spoofed_client_header_fixture')?.observed,
    '가상 판정 pass step_up/step_up_required');
  assert.equal(results.find(result => result.attackId === 'anonymous_training_notes_read')?.observed,
    'HTTP 401 body={"error":"AUTHENTICATION_REQUIRED"}');
});

test('seventh-stage check records fixture outcomes and marks live reauthentication unexecuted', async () => {
  const results = await runAttackChecks({ ...config, step: 7 });
  assert.equal(results.find(result => result.attackId === 'composite_anomaly_fixture')?.observed,
    '가상 판정 pass step_up/step_up_required');
  assert.equal(results.find(result => result.attackId === 'spoofed_client_header_fixture')?.observed,
    '가상 판정 pass step_up/step_up_required');
  assert.match(results.find(result => result.attackId === 'live_reauthentication_block')?.observed, /^미실행:/u);
  assert.equal(results.some(result => /token|Bearer|JWT/i.test(JSON.stringify(result))), false);
  assert.equal(results.some(result => result.attackId === 'anonymous_training_notes_read'), false);
});
