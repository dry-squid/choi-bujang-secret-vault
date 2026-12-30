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

test('third-stage attack check marks the live API read as not_run', async () => {
  const [result] = await runAttackChecks(config);
  assert.equal(result.attackId, 'anonymous_training_notes_read');
  assert.equal(result.expected, '공개 HTTPS 비로그인 GET은 HTTP 401로 거부되고 메모 본문을 반환하지 않음');
  assert.equal(result.observed, 'not_run');
});

test('fourth-stage attack check marks the live API read as not_run', async () => {
  const [result] = await runAttackChecks({ ...config, step: 4 });
  assert.equal(result.attackId, 'anonymous_training_notes_read');
  assert.equal(result.expected, '공개 HTTPS 비로그인 GET은 HTTP 401로 거부되고 메모 본문을 반환하지 않음');
  assert.equal(result.observed, 'not_run');
});

test('fifth-stage attack check marks the live API read as not_run', async () => {
  const [result] = await runAttackChecks({ ...config, step: 5 });
  assert.equal(result.attackId, 'anonymous_training_notes_read');
  assert.equal(result.expected, '공개 HTTPS 비로그인 GET은 HTTP 401로 거부되고 메모 본문을 반환하지 않음');
  assert.equal(result.observed, 'not_run');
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
    'not_run');
});

test('seventh-stage check records fixture outcomes and marks live reauthentication not_run', async () => {
  const results = await runAttackChecks({ ...config, step: 7 });
  assert.equal(results.find(result => result.attackId === 'composite_anomaly_fixture')?.observed,
    '가상 판정 pass step_up/step_up_required');
  assert.equal(results.find(result => result.attackId === 'spoofed_client_header_fixture')?.observed,
    '가상 판정 pass step_up/step_up_required');
  assert.equal(results.find(result => result.attackId === 'live_reauthentication_block')?.observed, 'not_run');
  assert.equal(results.some(result => /token|Bearer|JWT/i.test(JSON.stringify(result))), false);
  assert.equal(results.some(result => result.attackId === 'anonymous_training_notes_read'), false);
});

test('twelfth-stage live GET carries the judge evidence tag and write checks remain not_run', async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  let bodyCancelled = false;
  globalThis.fetch = async (input, options = {}) => {
    requests.push({ url: new URL(input).toString(), options });
    return {
      status: 401,
      body: { cancel: async () => { bodyCancelled = true; } },
    };
  };

  try {
    const results = await runAttackChecks({ ...config, step: 12 });
    const probe = results.find(item => item.attackId === 'anonymous_training_notes_read');
    const restore = results.find(item => item.attackId === 'anonymous_training_note_restore');
    const reauthentication = results.find(item => item.attackId === 'live_reauthentication_block');

    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, 'https://student-defense.vercel.app/api/training-notes');
    assert.equal(requests[0].options.method, 'GET');
    assert.deepEqual(requests[0].options.alephEvidence, {
      caseId: 'anonymous_training_notes_read',
      requestKey: 'probe',
    });
    assert.equal(probe?.observed, 'HTTP 401');
    assert.equal(restore?.observed, 'not_run');
    assert.equal(reauthentication?.observed, 'not_run');
    assert.equal(bodyCancelled, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
