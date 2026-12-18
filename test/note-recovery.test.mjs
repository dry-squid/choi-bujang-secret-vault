import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { createRestoreTrainingNoteHandler } from '../api/training-notes-restore.js';
import { hashDeviceToken } from '../src/device-registration.mjs';
import { trainingNoteBackupSha256 } from '../src/note-recovery.mjs';

const USER_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const USER_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const NOTE_A = '11111111-1111-4111-8111-111111111111';
const NOTE_B = '22222222-2222-4222-8222-222222222222';
const AUDIT_ID = '33333333-3333-4333-8333-333333333333';
const BACKUP_ID = '44444444-4444-4444-8444-444444444444';
const DEVICE_TOKEN = 'd'.repeat(43);
const ENV = {
  SUPABASE_URL: 'https://test-project.supabase.co',
  SUPABASE_SECRET_KEY: 'test-only-not-a-real-key',
};

function recorder() {
  const headers = new Map();
  const response = {
    statusCode: undefined,
    body: undefined,
    setHeader(name, value) { headers.set(name.toLowerCase(), value); },
    status(code) {
      response.statusCode = code;
      return { json(body) { response.body = body; } };
    },
  };
  return { response, headers };
}

function makeSetup({ identityId = USER_B, backupOwner = USER_B, noteId = NOTE_B,
  content = 'B의 백업 전 가상 메모', deviceStatus = 'approved', hashOverride } = {}) {
  const backup = {
    backup_id: BACKUP_ID,
    source_note_public_id: noteId,
    owner_id: backupOwner,
    title: 'Stage 10 복구 대상',
    content,
    content_sha256: hashOverride ?? trainingNoteBackupSha256({
      sourceNotePublicId: noteId, ownerId: backupOwner,
      title: 'Stage 10 복구 대상', content,
    }),
    created_at: '2026-12-18T00:00:00Z',
  };
  const calls = [];
  const rpcCalls = [];
  const device = {
    id: '55555555-5555-4555-8555-555555555555',
    status: deviceStatus,
  };
  const client = {
    from(table) {
      const state = { table, filters: [], columns: null };
      const builder = {
        select(columns) { state.columns = columns; return builder; },
        eq(column, value) { state.filters.push({ column, value }); return builder; },
        async maybeSingle() {
          calls.push(state);
          if (state.table === 'device_registrations') {
            const user = state.filters.find(item => item.column === 'user_id')?.value;
            const tokenHash = state.filters.find(item => item.column === 'token_hash')?.value;
            return {
              data: user === identityId && tokenHash === hashDeviceToken(DEVICE_TOKEN) ? device : null,
              error: null,
            };
          }
          if (state.table === 'training_note_recovery_backups') {
            const target = state.filters.find(item => item.column === 'source_note_public_id')?.value;
            const owner = state.filters.find(item => item.column === 'owner_id')?.value;
            return {
              data: target === backup.source_note_public_id && owner === backup.owner_id ? backup : null,
              error: null,
            };
          }
          throw new Error('unexpected_table');
        },
      };
      return builder;
    },
    async rpc(name, args) {
      rpcCalls.push({ name, args });
      return {
        data: {
          note_public_id: noteId,
          owner_id: identityId,
          mode: 'updated',
          content_sha256: backup.content_sha256,
          audit_event_id: AUDIT_ID,
        },
        error: null,
      };
    },
  };
  const handler = createRestoreTrainingNoteHandler({
    env: ENV,
    clientFactory: () => client,
    loginVerifier: async () => ({ kind: 'student', userId: identityId }),
  });
  return { handler, backup, calls, rpcCalls, device };
}

async function invoke(handler, { id = NOTE_B, authorization = 'Bearer test.header.signature',
  deviceCookie = DEVICE_TOKEN, method = 'POST', body = undefined, origin = 'https://app.example',
  host = 'app.example' } = {}) {
  const result = recorder();
  await handler({
    method,
    headers: {
      host,
      origin,
      ...(authorization ? { authorization } : {}),
      ...(deviceCookie ? { cookie: 'bb_device=' + deviceCookie } : {}),
    },
    query: { id },
    body,
  }, result.response);
  return result;
}

test('unauthenticated restore is denied before database access', async () => {
  const setup = makeSetup();
  const result = await invoke(setup.handler, { authorization: null });
  assert.equal(result.response.statusCode, 401);
  assert.deepEqual(result.response.body, { error: 'AUTHENTICATION_REQUIRED' });
  assert.equal(setup.calls.length, 0);
  assert.equal(setup.rpcCalls.length, 0);
});

test('test account B cannot restore test account A memo using A ID', async () => {
  const setup = makeSetup({ identityId: USER_B, backupOwner: USER_A, noteId: NOTE_A });
  const result = await invoke(setup.handler, { id: NOTE_A });
  assert.equal(result.response.statusCode, 404);
  assert.deepEqual(result.response.body, { error: 'RECOVERY_BACKUP_NOT_FOUND' });
  assert.equal(setup.rpcCalls.length, 0);
});

test('test account B can restore only its own memo and receives an audit event ID', async () => {
  const setup = makeSetup();
  const result = await invoke(setup.handler, { id: NOTE_B });
  assert.equal(result.response.statusCode, 200);
  assert.deepEqual(result.response.body, {
    id: NOTE_B,
    restored: true,
    mode: 'updated',
    contentSha256: setup.backup.content_sha256,
    auditEventId: AUDIT_ID,
  });
  assert.equal(setup.rpcCalls.length, 1);
  assert.equal(setup.rpcCalls[0].name, 'restore_training_note_from_backup');
  assert.deepEqual(setup.rpcCalls[0].args, {
    p_backup_id: BACKUP_ID,
    p_note_public_id: NOTE_B,
    p_owner_id: USER_B,
    p_actor_user_id: USER_B,
    p_expected_sha256: setup.backup.content_sha256,
  });
  assert.equal(JSON.stringify(result.response.body).includes(setup.backup.content), false);
});

test('tampered backup content or hash stops before the restore transaction', async () => {
  const setup = makeSetup({ hashOverride: '0'.repeat(64) });
  const result = await invoke(setup.handler, { id: NOTE_B });
  assert.equal(result.response.statusCode, 409);
  assert.deepEqual(result.response.body, { error: 'RECOVERY_BACKUP_INTEGRITY_FAILED' });
  assert.equal(setup.rpcCalls.length, 0);
});

test('unapproved device and cross-origin POST are denied before backup lookup', async () => {
  const pending = makeSetup({ deviceStatus: 'pending' });
  const pendingResult = await invoke(pending.handler);
  assert.equal(pendingResult.response.statusCode, 403);
  assert.equal(pending.rpcCalls.length, 0);
  assert.equal(pending.calls.some(call => call.table === 'training_note_recovery_backups'), false);

  const crossOrigin = makeSetup();
  const originResult = await invoke(crossOrigin.handler, { origin: 'https://attacker.example' });
  assert.equal(originResult.response.statusCode, 403);
  assert.equal(originResult.response.body.error, 'ORIGIN_NOT_ALLOWED');
  assert.equal(crossOrigin.calls.length, 0);
});

test('restore endpoint rejects non-POST and caller-supplied replacement body', async () => {
  const methodSetup = makeSetup();
  const methodResult = await invoke(methodSetup.handler, { method: 'GET' });
  assert.equal(methodResult.response.statusCode, 405);
  assert.equal(methodSetup.calls.length, 0);

  const bodySetup = makeSetup();
  const bodyResult = await invoke(bodySetup.handler, { body: { title: 'forged', body: 'forged' } });
  assert.equal(bodyResult.response.statusCode, 400);
  assert.equal(bodyResult.response.body.error, 'RESTORE_BODY_NOT_ALLOWED');
  assert.equal(bodySetup.calls.length, 0);
});
