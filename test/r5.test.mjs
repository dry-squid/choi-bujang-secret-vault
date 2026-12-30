import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deploymentIdentity } from '../scripts/deployment-identity.mjs';
import { runAttackChecks } from '../src/attack-check.mjs';

const OTHER_USER_NOTE_ID = 'e826c514-78d8-4932-b989-1b7aa91a7a78';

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

test('third-stage GET probes remain not_run before Stage 8', async () => {
  const results = await runAttackChecks(config);
  for (const attackId of ['anonymous_training_notes_read', 'cross_user_training_note_read']) {
    assert.equal(results.find(item => item.attackId === attackId)?.observed, 'not_run');
  }
});

test('fourth-stage GET probes remain not_run before Stage 8', async () => {
  const results = await runAttackChecks({ ...config, step: 4 });
  for (const attackId of ['anonymous_training_notes_read', 'cross_user_training_note_read']) {
    assert.equal(results.find(item => item.attackId === attackId)?.observed, 'not_run');
  }
});

test('fifth-stage GET probes remain not_run before Stage 8', async () => {
  const results = await runAttackChecks({ ...config, step: 5 });
  for (const attackId of ['anonymous_training_notes_read', 'cross_user_training_note_read']) {
    assert.equal(results.find(item => item.attackId === attackId)?.observed, 'not_run');
  }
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
    'cross_user_training_note_read',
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
  assert.equal(results.find(result => result.attackId === 'cross_user_training_note_read')?.observed,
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
  assert.equal(results.some(result => ['anonymous_training_notes_read', 'cross_user_training_note_read'].includes(result.attackId)), false);
});

test('twelfth-stage anonymous and cross-user GET probes run sequentially with matching judge evidence tags', async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  let bodiesCancelled = 0;
  globalThis.fetch = async (input, options = {}) => {
    requests.push({ url: new URL(input).toString(), options });
    return {
      status: requests.length === 1 ? 401 : 404,
      body: { cancel: async () => { bodiesCancelled += 1; } },
    };
  };

  try {
    const results = await runAttackChecks({ ...config, step: 12 });
    const anonymous = results.find(item => item.attackId === 'anonymous_training_notes_read');
    const crossUser = results.find(item => item.attackId === 'cross_user_training_note_read');
    const restore = results.find(item => item.attackId === 'anonymous_training_note_restore');
    const reauthentication = results.find(item => item.attackId === 'live_reauthentication_block');

    assert.equal(requests.length, 2);
    assert.equal(requests[0].url, 'https://student-defense.vercel.app/api/training-notes');
    assert.equal(requests[1].url, `https://student-defense.vercel.app/api/training-notes/${OTHER_USER_NOTE_ID}`);
    assert.equal(requests[0].options.method, 'GET');
    assert.equal(requests[1].options.method, 'GET');
    assert.deepEqual(requests[0].options.alephEvidence, {
      caseId: 'anonymous_training_notes_read',
      requestKey: 'probe',
    });
    assert.deepEqual(requests[1].options.alephEvidence, {
      caseId: 'cross_user_training_note_read',
      requestKey: 'probe',
    });
    assert.equal(requests[0].options.credentials, 'omit');
    assert.equal(requests[1].options.credentials, 'include');
    assert.equal(anonymous?.observed, 'HTTP 401');
    assert.equal(crossUser?.observed, 'HTTP 404');
    assert.equal(restore?.observed, 'not_run');
    assert.equal(reauthentication?.observed, 'not_run');
    assert.equal(bodiesCancelled, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
