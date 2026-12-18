import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export function sha256Hex(value) {
  return createHash('sha256').update(String(value).replace(/\r\n/gu, '\n'), 'utf8').digest('hex');
}

export function verifyPolicySnapshot(snapshotText, expectedSha256) {
  if (typeof snapshotText !== 'string' || typeof expectedSha256 !== 'string'
      || !/^[a-f0-9]{64}$/iu.test(expectedSha256.trim())) {
    throw new Error('invalid_policy_snapshot_metadata');
  }
  const actualSha256 = sha256Hex(snapshotText);
  if (actualSha256 !== expectedSha256.trim().toLowerCase()) {
    throw new Error('policy_snapshot_hash_mismatch');
  }
  let snapshot;
  try { snapshot = JSON.parse(snapshotText); } catch { throw new Error('invalid_policy_snapshot_json'); }
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) {
    throw new Error('invalid_policy_snapshot_shape');
  }
  return { snapshot, sha256: actualSha256 };
}

function flatten(value, prefix = '', output = {}) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [key, child] of Object.entries(value)) flatten(child, prefix ? prefix + '.' + key : key, output);
  } else {
    output[prefix] = JSON.stringify(value);
  }
  return output;
}

export function previewPolicyRestore(currentPolicy, snapshot) {
  if (!currentPolicy || typeof currentPolicy !== 'object' || Array.isArray(currentPolicy)
      || !snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) {
    throw new Error('invalid_policy_shape');
  }
  const current = flatten(currentPolicy);
  const safe = flatten(snapshot);
  const keys = new Set([...Object.keys(current), ...Object.keys(safe)]);
  const changes = [...keys].sort().filter(key => current[key] !== safe[key]).map(field => ({
    field,
    currentValue: current[field] ?? '(missing)',
    restoredValue: safe[field] ?? '(removed)',
  }));
  return { changeCount: changes.length, changes };
}

// Writes only to a separate recovery artifact. It never mutates the live policy or database.
export function restorePolicyCopy({
  snapshotPath, hashPath = snapshotPath + '.sha256', candidatePath,
  outputPath, auditPath, actor = 'local_operator',
} = {}) {
  for (const path of [snapshotPath, hashPath, candidatePath, outputPath, auditPath]) {
    if (typeof path !== 'string' || !path.trim()) throw new Error('recovery_path_required');
  }
  const sourcePaths = new Set([resolve(snapshotPath), resolve(hashPath), resolve(candidatePath)]);
  const resolvedOutput = resolve(outputPath);
  const resolvedAudit = resolve(auditPath);
  if (sourcePaths.has(resolvedOutput) || sourcePaths.has(resolvedAudit)
      || resolvedOutput === resolvedAudit || !resolvedOutput.endsWith('.restored.json')) {
    throw new Error('restore_output_must_be_separate_artifact');
  }
  if (existsSync(resolvedOutput)) throw new Error('restore_output_already_exists');
  if (!existsSync(snapshotPath) || !existsSync(hashPath) || !existsSync(candidatePath)) {
    throw new Error('recovery_input_missing');
  }
  const snapshotText = readFileSync(snapshotPath, 'utf8');
  const expectedHash = readFileSync(hashPath, 'utf8').trim();
  const { snapshot, sha256 } = verifyPolicySnapshot(snapshotText, expectedHash);
  const candidate = JSON.parse(readFileSync(candidatePath, 'utf8'));
  const preview = previewPolicyRestore(candidate, snapshot);
  const restored = { ...snapshot, restoredFromSha256: sha256 };
  const audit = {
    at: new Date().toISOString(),
    action: 'policy_copy_restore',
    actor: String(actor).slice(0, 80),
    verifiedSnapshotSha256: sha256,
    changeCount: preview.changeCount,
    changedFields: preview.changes.map(item => item.field),
    outputArtifact: resolve(outputPath).split(/[\\/]/u).pop(),
    livePolicyChanged: false,
  };
  mkdirSync(dirname(resolve(outputPath)), { recursive: true });
  mkdirSync(dirname(resolve(auditPath)), { recursive: true });
  const tempOutput = resolve(outputPath) + '.tmp';
  writeFileSync(tempOutput, JSON.stringify(restored, null, 2) + '\n', { flag: 'wx' });
  renameSync(tempOutput, resolve(outputPath));
  writeFileSync(resolve(auditPath), JSON.stringify(audit) + '\n', { flag: 'a' });
  return { preview, restored, audit };
}
