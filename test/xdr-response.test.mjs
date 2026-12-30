import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { buildDenyProposals, readSafeAlerts } from '../src/xdr-response.mjs';
import { prepareXdrResponse } from '../scripts/xdr-respond.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

test('safe XDR alert reader redacts credentials and exposes only bounded metadata', () => {
  const [alert] = readSafeAlerts([{
    id: 'fixture-1',
    timestamp: '2026-12-01T10:00:00Z',
    rule: { level: 12, description: 'password=do-not-show token=eyJabc.def.ghi' },
    data: { srcip: '192.0.2.10', srcuser: 'user01' },
  }]);
  assert.deepEqual(alert, {
    alertId: 'fixture-1',
    timestamp: '2026-12-01T10:00:00Z',
    sourceIp: '192.0.2.10',
    sourceUser: 'user01',
    ruleLevel: 12,
    description: 'password=[REDACTED] token=[REDACTED]',
  });
  assert.equal(JSON.stringify(alert).includes('do-not-show'), false);
});

test('deny proposals require strong block decisions, valid IPs and expire after one hour', () => {
  const nowMs = Date.parse('2026-12-30T00:00:00Z');
  const alerts = [
    { id: 'block-1', data: { srcip: '192.0.2.10' } },
    { id: 'weak-1', data: { srcip: '198.51.100.10' } },
    { id: 'invalid-ip', data: { srcip: '999.1.1.1' } },
    { id: 'duplicate-ip', data: { srcip: '192.0.2.10' } },
  ];
  const decisions = [
    { alertId: 'block-1', action: 'block', confidence: 0.9, reason: 'clear attack' },
    { alertId: 'weak-1', action: 'block', confidence: 0.84, reason: 'weak' },
    { alertId: 'invalid-ip', action: 'block', confidence: 0.99, reason: 'invalid address' },
    { alertId: 'duplicate-ip', action: 'block', confidence: 0.95, reason: 'stronger duplicate' },
  ];
  const proposals = buildDenyProposals('brute-force', alerts, decisions, nowMs);
  assert.equal(proposals.length, 1);
  assert.equal(proposals[0].alertId, 'duplicate-ip');
  assert.equal(proposals[0].confidence, 0.95);
  assert.equal(proposals[0].scope, 'fixture_only');
  assert.equal(proposals[0].enforcement, 'proposal_only');
  assert.equal(proposals[0].expiresAt, '2026-12-30T01:00:00.000Z');
});

test('all six modules produce fixture-only response plans without enforcement', async () => {
  const tempRoot = await mkdtemp(join(tmpdir(), 'xdr-response-'));
  const moduleKeys = ['brute-force', 'web-injection', 'known-cve', 'persistence', 'privilege', 'exfiltration'];
  try {
    await mkdir(join(tempRoot, 'xdr', 'fixtures'), { recursive: true });
    for (const moduleKey of moduleKeys) {
      await mkdir(join(tempRoot, 'xdr', moduleKey), { recursive: true });
      await cp(join(root, 'xdr', 'fixtures', moduleKey + '.json'), join(tempRoot, 'xdr', 'fixtures', moduleKey + '.json'));
      await cp(join(root, 'xdr', moduleKey, 'decide.mjs'), join(tempRoot, 'xdr', moduleKey, 'decide.mjs'));
    }
    for (const moduleKey of moduleKeys) {
      const plan = await prepareXdrResponse({ root: tempRoot, moduleKey, nowMs: Date.parse('2026-12-30T00:00:00Z') });
      assert.equal(plan.schema, 'aleph.xdr.response-plan.v1');
      assert.equal(plan.source, 'repository_fixture');
      assert.equal(plan.enforcement, 'proposal_only');
      assert.ok(plan.alertCount >= 20);
      assert.equal(plan.denyProposalCount, plan.denyProposals.length);
      const saved = JSON.parse(await readFile(join(tempRoot, 'xdr', moduleKey, 'response-plan.json'), 'utf8'));
      assert.deepEqual(saved, plan);
    }
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
});
