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
