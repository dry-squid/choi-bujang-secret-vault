import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { previewPolicyRestore, verifyPolicySnapshot, restorePolicyCopy } from '../src/recovery.mjs';

const args = process.argv.slice(2);
const value = name => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : null;
};
const snapshotPath = value('--snapshot');
const candidatePath = value('--candidate');
if (!snapshotPath || !candidatePath) {
  process.stderr.write('사용법: node scripts/recovery-tool.mjs --snapshot <policy.snapshot.json> --candidate <current-policy.json> [--write-copy --output <name.restored.json> --audit <audit.jsonl>]\n');
  process.exitCode = 2;
} else {
  try {
    const snapshotText = readFileSync(snapshotPath, 'utf8');
    const hashPath = value('--hash') || snapshotPath + '.sha256';
    const expectedHash = readFileSync(hashPath, 'utf8').trim();
    const { snapshot, sha256 } = verifyPolicySnapshot(snapshotText, expectedHash);
    const candidate = JSON.parse(readFileSync(candidatePath, 'utf8'));
    if (candidate.schema !== snapshot.schema || candidate.policyVersion !== snapshot.policyVersion
        || candidate.stage !== snapshot.stage) throw new Error('policy_snapshot_version_mismatch');
    const preview = previewPolicyRestore(candidate, snapshot);
    process.stdout.write('=== 복구 실행 전 확인 ===\n');
    process.stdout.write('검증된 기준 버전: ' + snapshot.policyVersion + ' (Stage ' + snapshot.stage + ')\n');
    process.stdout.write('시험 정책 버전: ' + candidate.policyVersion + ' (Stage ' + candidate.stage + ')\n');
    process.stdout.write('검증된 사본 SHA-256: ' + sha256 + '\n');
    process.stdout.write('변경 예정 항목: ' + preview.changeCount + '건\n');
    for (const item of preview.changes) {
      process.stdout.write('- ' + item.field + ': ' + item.currentValue + ' -> ' + item.restoredValue + '\n');
    }
    if (args.includes('--write-copy')) {
      const outputPath = value('--output');
      const auditPath = value('--audit');
      if (!outputPath || !auditPath) throw new Error('--write-copy requires --output and --audit');
      const result = restorePolicyCopy({ snapshotPath, hashPath, candidatePath, outputPath, auditPath });
      process.stdout.write('복구 사본 생성: ' + result.audit.outputArtifact + '\n');
      process.stdout.write('운영 정책 및 데이터베이스는 변경하지 않았습니다.\n');
    } else {
      process.stdout.write('미리보기만 수행했습니다. 파일은 변경하지 않았습니다.\n');
    }
  } catch (error) {
    process.stderr.write((error instanceof Error ? error.message : 'recovery_failed') + '\n');
    process.exitCode = 1;
  }
}
