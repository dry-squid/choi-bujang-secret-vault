import { createHash } from 'node:crypto';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const SHA256 = /^[a-f0-9]{64}$/iu;

// Keep this canonical representation identical to the PostgreSQL migration.
export function trainingNoteBackupSha256({ sourceNotePublicId, ownerId, title, content } = {}) {
  if (typeof sourceNotePublicId !== 'string' || !UUID.test(sourceNotePublicId)
      || typeof ownerId !== 'string' || !UUID.test(ownerId)
      || typeof title !== 'string' || typeof content !== 'string') {
    throw new TypeError('invalid_recovery_backup_fields');
  }
  const canonical = [sourceNotePublicId.toLowerCase(), ownerId.toLowerCase(), title, content].join('\n');
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

export function verifyTrainingNoteBackup(backup, { notePublicId, ownerId } = {}) {
  if (!backup || typeof backup !== 'object' || Array.isArray(backup)
      || backup.source_note_public_id !== notePublicId
      || backup.owner_id !== ownerId) {
    throw new Error('recovery_backup_identity_mismatch');
  }
  if (typeof backup.content_sha256 !== 'string' || !SHA256.test(backup.content_sha256)) {
    throw new Error('recovery_backup_hash_missing');
  }
  const actual = trainingNoteBackupSha256({
    sourceNotePublicId: backup.source_note_public_id,
    ownerId: backup.owner_id,
    title: backup.title,
    content: backup.content,
  });
  if (actual !== backup.content_sha256.toLowerCase()) {
    throw new Error('recovery_backup_hash_mismatch');
  }
  return actual;
}
