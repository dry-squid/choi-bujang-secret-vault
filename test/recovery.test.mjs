import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { sha256Hex, verifyPolicySnapshot, previewPolicyRestore, restorePolicyCopy } from '../src/recovery.mjs';

test('정책 사본은 SHA-256이 일치할 때만 읽는다', () => {
  const text = '{"rules":{"device_registered":"deny"}}\n';
  const verified = verifyPolicySnapshot(text, sha256Hex(text));
  assert.equal(verified.snapshot.rules.device_registered, 'deny');
  assert.throws(() => verifyPolicySnapshot(text, '0'.repeat(64)), /policy_snapshot_hash_mismatch/u);
});

test('정책 복구 미리보기는 차이만 계산한다', () => {
  const result = previewPolicyRestore({ rules: { a: 'allow', b: 'deny' } }, { rules: { a: 'deny' } });
  assert.equal(result.changeCount, 2);
});

test('복구는 별도 사본과 감사 기록만 만들고 원본 후보를 덮어쓰지 않는다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vault-recovery-'));
  try {
    const snapshot = join(dir, 'policy.snapshot.json');
    const hash = snapshot + '.sha256';
    const candidate = join(dir, 'current.json');
    const output = join(dir, 'current.restored.json');
    const audit = join(dir, 'audit.jsonl');
    const safeText = JSON.stringify({ rules: { access: 'owner_only' } }, null, 2) + '\n';
    writeFileSync(snapshot, safeText);
    writeFileSync(hash, sha256Hex(safeText));
    writeFileSync(candidate, JSON.stringify({ rules: { access: 'any_user' } }));
    const before = readFileSync(candidate, 'utf8');
    const result = restorePolicyCopy({ snapshotPath: snapshot, hashPath: hash, candidatePath: candidate, outputPath: output, auditPath: audit });
    assert.equal(result.audit.livePolicyChanged, false);
    assert.equal(readFileSync(candidate, 'utf8'), before);
    assert.equal(JSON.parse(readFileSync(output, 'utf8')).rules.access, 'owner_only');
    assert.equal(readFileSync(audit, 'utf8').includes('"livePolicyChanged":false'), true);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});


test('Stage 10 checked-in policy snapshot matches its SHA-256 and intrusion changes one rule only', () => {
  const snapshotText = readFileSync(new URL('../recovery/policy.snapshot.json', import.meta.url), 'utf8');
  const expectedHash = readFileSync(new URL('../recovery/policy.snapshot.json.sha256', import.meta.url), 'utf8').trim();
  const candidate = JSON.parse(readFileSync(new URL('../recovery/policy.intruded.fixture.json', import.meta.url), 'utf8'));
  const { snapshot, sha256 } = verifyPolicySnapshot(snapshotText, expectedHash);
  assert.equal(sha256, expectedHash);
  assert.equal(candidate.schema, snapshot.schema);
  const diff = previewPolicyRestore(candidate, snapshot);
  assert.equal(diff.changeCount, 1);
  assert.deepEqual(diff.changes.map(item => item.field), ['decider.ruleSemantics.device_registered']);
  assert.equal(diff.changes[0].currentValue, '"allow_when_deviceRegistered_is_false"');
  assert.equal(diff.changes[0].restoredValue, '"deny_when_deviceRegistered_is_not_true"');
});

test('Stage 10 recovery appends audit history and refuses to overwrite an existing restored copy', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vault-stage10-recovery-'));
  try {
    const snapshot = join(dir, 'policy.snapshot.json');
    const hash = snapshot + '.sha256';
    const candidate = join(dir, 'current.json');
    const output = join(dir, 'current.restored.json');
    const audit = join(dir, 'audit.jsonl');
    const text = JSON.stringify({ schema: 'test', rules: { access: 'owner_only' } }) + '\n';
    writeFileSync(snapshot, text);
    writeFileSync(hash, sha256Hex(text));
    writeFileSync(candidate, JSON.stringify({ schema: 'test', rules: { access: 'any_user' } }));
    writeFileSync(audit, '{"previous":"preserved"}\n');
    const before = readFileSync(candidate, 'utf8');
    restorePolicyCopy({ snapshotPath: snapshot, hashPath: hash, candidatePath: candidate, outputPath: output, auditPath: audit });
    assert.equal(readFileSync(candidate, 'utf8'), before);
    assert.match(readFileSync(audit, 'utf8'), /"previous":"preserved"/u);
    assert.equal(readFileSync(audit, 'utf8').trim().split(/\r?\n/u).length, 2);
    assert.throws(() => restorePolicyCopy({
      snapshotPath: snapshot, hashPath: hash, candidatePath: candidate, outputPath: output, auditPath: audit,
    }), /restore_output_already_exists/u);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
