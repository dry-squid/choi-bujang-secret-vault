import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decide, RULE_IDS } from '../src/decider.mjs';
import { fixtureRequests } from '../scripts/fixture-7.mjs';
import { checkDecider } from '../scripts/decider-test.mjs';

const RESPONSE_KEYS = 'decision,reasonCode,requestId,ruleIds,schema';

function assertContractResponse(input, output) {
  assert.deepEqual(Object.keys(output).sort(), RESPONSE_KEYS.split(','));
  assert.equal(output.schema, 'aleph.decision.v1');
  assert.equal(output.requestId, input?.requestId && /^[a-f0-9-]{36}$/iu.test(input.requestId)
    ? input.requestId : null);
  assert.ok(['allow', 'deny', 'step_up'].includes(output.decision));
  assert.ok(Array.isArray(output.ruleIds) && output.ruleIds.length > 0);
  assert.ok(output.ruleIds.every(rule => RULE_IDS.includes(rule)));
}

test('ordinary fixture allows and the composite time-network-volume event requires step-up', async () => {
  const { normal, suspicious } = fixtureRequests();
  const ordinary = await decide(normal);
  const composite = await decide(suspicious);
  assertContractResponse(normal, ordinary);
  assertContractResponse(suspicious, composite);
  assert.equal(ordinary.decision, 'allow');
  assert.equal(ordinary.reasonCode, 'approved');
  assert.equal(composite.decision, 'step_up');
  assert.equal(composite.reasonCode, 'step_up_required');
  assert.ok(composite.ruleIds.includes('step_up_required'));
});

test('Stage 11 neutral baseline allows only a valid hour and keeps registered-device gate', async () => {
  const { normal, suspicious } = fixtureRequests();
  const { recentEvents: _unusedEvents, ...base } = normal;
  const neutral = { ...base, signals: { source: 'none', region: 'unknown', network: 'unknown', hour: 14 } };
  const allowed = await decide(neutral);
  assert.equal(allowed.decision, 'allow');
  assert.equal(allowed.reasonCode, 'approved');

  const invalidHour = { ...neutral, signals: { ...neutral.signals, hour: 24 } };
  const rejected = await decide(invalidHour);
  assert.equal(rejected.decision, 'step_up');
  assert.equal(rejected.reasonCode, 'step_up_required');

  const unregistered = await decide({ ...neutral, deviceRegistered: false });
  assert.equal(unregistered.decision, 'deny');
  assert.equal(unregistered.reasonCode, 'device_not_registered');

  const composite = await decide(suspicious);
  assert.equal(composite.decision, 'step_up');
  assert.equal(composite.reasonCode, 'step_up_required');
});

test('region alone does not permanently deny and unregistered device keeps existing rule', async () => {
  const regionOnly = fixtureRequests().foreignOnly;
  const regionResult = await decide(regionOnly);
  assert.equal(regionResult.decision, 'allow');
  assert.equal(regionResult.reasonCode, 'approved');
  const unregistered = { ...fixtureRequests().normal, deviceRegistered: false };
  const result = await decide(unregistered);
  assert.equal(result.decision, 'deny');
  assert.equal(result.reasonCode, 'device_not_registered');
  assert.deepEqual(result.ruleIds, ['device_registered']);
});

test('missing and untrusted access signals or behavior are never defaulted to normal values', async () => {
  const fixtures = fixtureRequests();
  for (const name of ['missingBehavior', 'missingRegion', 'missingNetwork', 'missingHour',
    'missingSignals', 'untrustedSource']) {
    const input = name === 'missingBehavior'
      ? (({ recentEvents: _missingEvents, ...request }) => request)(fixtures[name])
      : fixtures[name];
    const result = await decide(input);
    assert.equal(result.decision, 'step_up', name);
    assert.equal(result.reasonCode, 'step_up_required', name);
    assertContractResponse(input, result);
  }
});

test('forged client header violates the exact contract and is not promoted into signals', async () => {
  const fixture = fixtureRequests();
  const normal = await decide(fixture.normal);
  const forged = await decide(fixture.spoofedHeader);
  assert.equal(normal.decision, 'allow');
  assert.equal(forged.decision, 'step_up');
  assert.equal(forged.reasonCode, 'step_up_required');
  assertContractResponse(fixture.spoofedHeader, forged);
  assert.deepEqual(fixture.spoofedHeader.signals, fixture.normal.signals);
  assert.equal(Object.hasOwn(fixture.spoofedHeader.signals, 'x-forwarded-for'), false);
});

test('role, identity, and device properties are not read from input', async () => {
  const base = fixtureRequests().normal;
  const proxy = new Proxy({ ...base, role: 'admin', identity: { userId: 'fake' }, device: { approval: true } }, {
    get(target, key, receiver) {
      assert.ok(!['role', 'identity', 'device'].includes(String(key)), `unexpected read: ${String(key)}`);
      return Reflect.get(target, key, receiver);
    },
  });
  const result = await decide(proxy);
  assert.equal(result.decision, 'step_up');
  assert.equal(result.reasonCode, 'step_up_required');
});

test('malformed requests still receive exact response shape and registered rule ids', async () => {
  for (const input of [null, {}, [], { requestId: 'not-a-uuid', deviceRegistered: false }]) {
    const result = await decide(input);
    assertContractResponse(input, result);
  }
});

test('local decider practice validates every fixture response and rule id', async () => {
  const results = await checkDecider({ decide, ruleIds: RULE_IDS });
  assert.equal(results.length, 13);
  assert.ok(results.every(result => result.passed));
});
