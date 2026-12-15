import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { createTrainingNotesHandler } from '../api/training-notes.js';
import { createLoginVerifier } from '../src/verify-login.mjs';

const config = JSON.parse(await readFile(new URL('../aleph.config.json', import.meta.url), 'utf8'));
const USER_A = '16fd2706-8baf-433b-82eb-8c7fada847da';
const USER_B = 'b6f1d8a1-2e5c-4a40-8bcb-49d499168d1d';
const OTHER_NOTE_ID = 'e826c514-78d8-4932-b989-1b7aa91a7a78';
const DEVICE_TOKEN = 'test-device-token-0123456789-abcdefghijklmnopqrstuvwxyz';

function createMemoryClient(rows, calls, markers, clientRole, devices) {
  return {
    from(table) {
      const tableRows = table === 'training_note_bootstrap' ? markers
        : table === 'device_registrations' ? devices : rows;
      const state = { table, operation: 'select', filters: [], payload: null, columns: null };
      const execute = single => {
        calls.push({
          table: state.table,
          operation: state.operation,
          filters: [...state.filters],
          payloadOwnerIds: (Array.isArray(state.payload) ? state.payload : [state.payload])
            .filter(record => record && typeof record === 'object' && Object.hasOwn(record, 'owner_id'))
            .map(record => record.owner_id),
          clientRole,
        });
        const matches = row => state.filters.every(({ column, value, operator }) => {
          if (operator === 'in') return value.includes(row[column]);
          if (operator === 'is') return row[column] === value;
          return row[column] === value;
        });
        let data;
        if (state.operation === 'insert') {
          const records = Array.isArray(state.payload) ? state.payload : [state.payload];
          for (const record of records) {
            if (tableRows.some(row => row.public_id === record.public_id
                || (table === 'training_notes' && row.owner_id === record.owner_id
                  && row.title === record.title))) {
              return { data: null, error: { code: '23505' } };
            }
          }
          const inserted = records.map(record => ({ ...record, created_at: '2026-12-07T00:00:00Z' }));
          tableRows.push(...inserted);
          data = inserted;
        } else if (state.operation === 'upsert') {
          const records = Array.isArray(state.payload) ? state.payload : [state.payload];
          data = [];
          for (const record of records) {
            const duplicate = tableRows.some(row => table === 'training_note_bootstrap'
              ? row.owner_id === record.owner_id
              : row.public_id === record.public_id
                || (row.owner_id === record.owner_id && row.title === record.title));
            if (!duplicate) {
              const inserted = {
                ...record,
                ...(table === 'training_notes' ? { public_id: randomUUID() } : {}),
                created_at: '2026-12-07T00:00:00Z',
              };
              tableRows.push(inserted);
              data.push(inserted);
            }
          }
        } else if (state.operation === 'update') {
          data = tableRows.filter(matches);
          if (data.some(row => tableRows.some(other => other !== row
              && other.owner_id === row.owner_id && other.title === state.payload.title))) {
            return { data: null, error: { code: '23505' } };
          }
          for (const row of data) Object.assign(row, state.payload);
        } else if (state.operation === 'delete') {
          data = tableRows.filter(matches);
          for (const row of data) tableRows.splice(tableRows.indexOf(row), 1);
        } else {
          data = tableRows.filter(matches);
        }
        return { data: single ? (data[0] ?? null) : data, error: null };
      };
      const builder = {
        select(columns) {
          state.columns = columns;
          return builder;
        },
        insert(payload) {
          state.operation = 'insert';
          state.payload = payload;
          return builder;
        },
        update(payload) {
          state.operation = 'update';
          state.payload = payload;
          return builder;
        },
        upsert(payload) {
          state.operation = 'upsert';
          state.payload = payload;
          return builder;
        },
        delete() {
          state.operation = 'delete';
          return builder;
        },
        eq(column, value) {
          state.filters.push({ column, value });
          return builder;
        },
        is(column, value) {
          state.filters.push({ column, value, operator: 'is' });
          return builder;
        },
        in(column, value) {
          state.filters.push({ column, value, operator: 'in' });
          return builder;
        },
        order() {
          return builder;
        },
        single() {
          return Promise.resolve(execute(true));
        },
        maybeSingle() {
          return Promise.resolve(execute(true));
        },
        then(resolve, reject) {
          return Promise.resolve(execute(false)).then(resolve, reject);
        },
      };
      return builder;
    },
  };
}

function makeToken(issuer) {
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ iss: issuer })}.test-signature`;
}

function createVerifier(userId, verifiedTokens) {
  return createLoginVerifier({
    config,
    supabaseClient: {
      auth: {
        getClaims: async token => {
          verifiedTokens.push(token);
          return {
            data: {
              claims: {
                iss: config.identityProvider.issuer,
                aud: config.identityProvider.audience,
                role: 'authenticated',
                sub: userId,
                exp: Math.floor(Date.now() / 1000) + 300,
              },
            },
            error: null,
          };
        },
      },
    },
  });
}

function createResponseRecorder() {
  const headers = new Map();
  const response = {
    headers,
    statusCode: undefined,
    body: undefined,
    setHeader(name, value) {
      headers.set(name.toLowerCase(), value);
    },
    status(code) {
      response.statusCode = code;
      return { json: body => { response.body = body; } };
    },
  };
  return { headers, response };
}

function makeHandler({ userId = USER_A, rows = [] } = {}) {
  const verifiedTokens = [];
  const databaseCalls = [];
  const markers = [];
  const devices = [{
    id: 'bcd4a73f-2e12-48b7-9d30-9d2fd15f7b5b',
    user_id: userId,
    token_hash: createHash('sha256').update(DEVICE_TOKEN, 'utf8').digest('hex'),
    status: 'approved',
  }];
  const clientContexts = [];
  const token = makeToken(config.identityProvider.issuer);
  const handler = createTrainingNotesHandler({
    env: {
      SUPABASE_URL: 'https://training-project.supabase.co',
      SUPABASE_SECRET_KEY: 'test-only-placeholder',
    },
    loginVerifier: createVerifier(userId, verifiedTokens),
    clientFactory: (url, key, options) => {
      const authorization = options?.global?.headers?.Authorization;
      const clientRole = authorization === undefined ? 'service_role' : 'authenticated';
      clientContexts.push({
        clientRole,
        hasAuthorizationOverride: authorization !== undefined,
        usesServerSecretKey: key === 'test-only-placeholder',
      });
      return createMemoryClient(rows, databaseCalls, markers, clientRole, devices);
    },
  });
  return { handler, token, rows, markers, devices, verifiedTokens, databaseCalls, clientContexts };
}

async function call(handler, token, {
  method = 'GET', id, query = {}, body, deviceToken = DEVICE_TOKEN,
} = {}) {
  const recorded = createResponseRecorder();
  await handler({
    method,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(deviceToken ? { cookie: `bb_device=${deviceToken}` } : {}),
    },
    query: { ...query, ...(id ? { id } : {}) },
    body,
  }, recorded.response);
  return recorded;
}

test('missing or pending device registration is denied before notes access', async () => {
  const setup = makeHandler();
  const missingCookie = await call(setup.handler, setup.token, { deviceToken: null });
  assert.equal(missingCookie.response.statusCode, 403);
  assert.deepEqual(missingCookie.response.body, { error: 'DEVICE_NOT_REGISTERED' });
  assert.equal(setup.databaseCalls.some(entry => entry.table === 'training_notes'), false);

  setup.devices[0].status = 'pending';
  const pending = await call(setup.handler, setup.token);
  assert.equal(pending.response.statusCode, 403);
  assert.deepEqual(pending.response.body, { error: 'DEVICE_NOT_APPROVED' });
  assert.equal(setup.databaseCalls.some(entry => entry.table === 'training_notes'), false);
});

test('missing authorization is rejected before verifier or database access', async () => {
  const setup = makeHandler();
  const recorded = await call(setup.handler, null, {
    method: 'POST',
    body: { title: 'forged', body: 'must not be returned', userId: USER_A, role: 'admin' },
  });

  assert.equal(recorded.response.statusCode, 401);
  assert.deepEqual(recorded.response.body, { error: 'AUTHENTICATION_REQUIRED' });
  assert.equal(setup.verifiedTokens.length, 0);
  assert.equal(setup.databaseCalls.length, 0);
  assert.equal(recorded.headers.get('cache-control'), 'no-store');
});

test('invalid bearer token is rejected without returning data', async () => {
  const setup = createTrainingNotesHandler({
    env: {
      SUPABASE_URL: 'https://training-project.supabase.co',
      SUPABASE_SECRET_KEY: 'test-only-placeholder',
    },
    clientFactory: () => { throw new Error('database must not be used'); },
  });
  const recorded = await call(setup, 'a.b.c');

  assert.equal(recorded.response.statusCode, 401);
  assert.deepEqual(recorded.response.body, { error: 'INVALID_AUTHORIZATION' });
});

test('verified identity scopes CRUD; browser-supplied identity fields cannot override it', async () => {
  const otherNote = {
    public_id: OTHER_NOTE_ID,
    owner_id: USER_B,
    title: '다른 사용자 메모',
    content: '비공개',
    created_at: '2026-12-07T00:00:00Z',
  };
  const setup = makeHandler({ rows: [otherNote] });

  const created = await call(setup.handler, setup.token, {
    method: 'POST',
    body: { title: '내 메모', body: '처음 내용' },
  });
  assert.equal(created.response.statusCode, 201);
  assert.match(created.response.body.id, /^[0-9a-f-]{36}$/iu);
  const createdRow = setup.rows.find(row => row.public_id === created.response.body.id);
  assert.equal(createdRow.owner_id, USER_A);
  assert.equal(createdRow.content, '처음 내용');

  const list = await call(setup.handler, setup.token, {
    query: { userId: USER_B, role: 'admin' },
  });
  assert.equal(list.response.statusCode, 200);
  assert.deepEqual(list.response.body, [{
    id: createdRow.public_id,
    title: '내 메모',
    body: '처음 내용',
  }]);

  const ownRead = await call(setup.handler, setup.token, { id: createdRow.public_id });
  assert.equal(ownRead.response.statusCode, 200);
  assert.deepEqual(ownRead.response.body, list.response.body[0]);
  const otherRead = await call(setup.handler, setup.token, { id: OTHER_NOTE_ID });
  assert.equal(otherRead.response.statusCode, 404);

  const rejectedSpoof = await call(setup.handler, setup.token, {
    method: 'PUT',
    id: createdRow.public_id,
    body: { title: '위조', body: '변경', owner_id: USER_B, userId: USER_B, role: 'admin' },
  });
  assert.equal(rejectedSpoof.response.statusCode, 400);
  assert.equal(createdRow.title, '내 메모');

  const updated = await call(setup.handler, setup.token, {
    method: 'PUT',
    id: createdRow.public_id,
    body: { title: '수정한 메모', body: '바뀐 내용' },
  });
  assert.equal(updated.response.statusCode, 200);
  assert.deepEqual(updated.response.body, {
    id: createdRow.public_id,
    title: '수정한 메모',
    body: '바뀐 내용',
  });

  const otherDelete = await call(setup.handler, setup.token, {
    method: 'DELETE',
    id: OTHER_NOTE_ID,
  });
  assert.equal(otherDelete.response.statusCode, 404);
  const deleted = await call(setup.handler, setup.token, {
    method: 'DELETE',
    id: createdRow.public_id,
  });
  assert.equal(deleted.response.statusCode, 200);
  const afterDelete = await call(setup.handler, setup.token, { id: createdRow.public_id });
  assert.equal(afterDelete.response.statusCode, 404);

  for (const operation of ['select', 'update', 'delete']) {
    assert.ok(setup.databaseCalls.some(entry => entry.table === 'training_notes'
      && entry.operation === operation
      && entry.clientRole === 'service_role'
      && entry.filters.some(filter => filter.column === 'owner_id' && filter.value === USER_A)));
  }
  const nonTemplateNoteCalls = setup.databaseCalls.filter(entry => entry.table === 'training_notes'
    && !entry.filters.some(filter => filter.column === 'owner_id' && filter.operator === 'is'
      && filter.value === null));
  assert.ok(nonTemplateNoteCalls.some(entry => entry.operation === 'insert'));
  assert.ok(nonTemplateNoteCalls.every(entry => entry.clientRole === 'service_role'));
  assert.ok(nonTemplateNoteCalls.every(entry => {
    if (['select', 'update', 'delete'].includes(entry.operation)) {
      return entry.filters.some(filter => filter.column === 'owner_id' && filter.value === USER_A);
    }
    return entry.payloadOwnerIds.length > 0
      && entry.payloadOwnerIds.every(ownerId => ownerId === USER_A);
  }));
  assert.ok(setup.databaseCalls.filter(entry => entry.table === 'training_note_bootstrap')
    .every(entry => entry.clientRole === 'service_role'));
  assert.ok(setup.clientContexts.every(context => context.clientRole === 'service_role'
    && !context.hasAuthorizationOverride && context.usesServerSecretKey));
  assert.ok(setup.verifiedTokens.length >= 8);
});

test('user B can CRUD their own notes but cannot access or change user A ownership', async () => {
  const setupA = makeHandler();
  const createdA = await call(setupA.handler, setupA.token, {
    method: 'POST',
    body: { title: 'A 메모', body: 'A 내용' },
  });
  assert.equal(createdA.response.statusCode, 201);
  assert.deepEqual(Object.keys(createdA.response.body), ['id']);

  const setupB = makeHandler({ userId: USER_B, rows: setupA.rows });
  const createdB = await call(setupB.handler, setupB.token, {
    method: 'POST',
    body: { title: 'B 메모', body: 'B 내용' },
  });
  assert.equal(createdB.response.statusCode, 201);
  const noteA = setupA.rows.find(row => row.public_id === createdA.response.body.id);
  const noteB = setupA.rows.find(row => row.public_id === createdB.response.body.id);
  assert.equal(noteA.owner_id, USER_A);
  assert.equal(noteB.owner_id, USER_B);

  const listA = await call(setupA.handler, setupA.token);
  const listB = await call(setupB.handler, setupB.token);
  assert.deepEqual(listA.response.body.map(note => note.id), [noteA.public_id]);
  assert.deepEqual(listB.response.body.map(note => note.id), [noteB.public_id]);

  const readB = await call(setupB.handler, setupB.token, { id: noteB.public_id });
  const readAByB = await call(setupB.handler, setupB.token, { id: noteA.public_id });
  const readBByA = await call(setupA.handler, setupA.token, { id: noteB.public_id });
  assert.deepEqual(readB.response.body, {
    id: noteB.public_id,
    title: 'B 메모',
    body: 'B 내용',
  });
  assert.equal(readAByB.response.statusCode, 404);
  assert.equal(readBByA.response.statusCode, 404);

  const updateAByB = await call(setupB.handler, setupB.token, {
    method: 'PUT',
    id: noteA.public_id,
    body: { title: '위조한 A 메모', body: '변경 시도' },
  });
  const updateBByA = await call(setupA.handler, setupA.token, {
    method: 'PUT',
    id: noteB.public_id,
    body: { title: '위조한 B 메모', body: '변경 시도' },
  });
  assert.equal(updateAByB.response.statusCode, 404);
  assert.equal(updateBByA.response.statusCode, 404);

  const changeOwner = await call(setupB.handler, setupB.token, {
    method: 'PUT',
    id: noteB.public_id,
    body: { title: '소유자 변경', body: '변경 시도', owner_id: USER_A },
  });
  assert.equal(changeOwner.response.statusCode, 400);
  assert.equal(noteB.owner_id, USER_B);
  assert.equal(noteB.title, 'B 메모');

  const updateB = await call(setupB.handler, setupB.token, {
    method: 'PUT',
    id: noteB.public_id,
    body: { title: 'B 수정 메모', body: 'B 수정 내용' },
  });
  assert.equal(updateB.response.statusCode, 200);
  assert.deepEqual(updateB.response.body, {
    id: noteB.public_id,
    title: 'B 수정 메모',
    body: 'B 수정 내용',
  });
  assert.deepEqual(Object.keys(updateB.response.body), ['id', 'title', 'body']);
  assert.equal(noteB.owner_id, USER_B);

  const deleteAByB = await call(setupB.handler, setupB.token, {
    method: 'DELETE',
    id: noteA.public_id,
  });
  const deleteBByA = await call(setupA.handler, setupA.token, {
    method: 'DELETE',
    id: noteB.public_id,
  });
  assert.equal(deleteAByB.response.statusCode, 404);
  assert.equal(deleteBByA.response.statusCode, 404);

  const deleteB = await call(setupB.handler, setupB.token, {
    method: 'DELETE',
    id: noteB.public_id,
  });
  assert.equal(deleteB.response.statusCode, 200);
  assert.deepEqual(deleteB.response.body, { id: noteB.public_id });

  const deleteA = await call(setupA.handler, setupA.token, {
    method: 'DELETE',
    id: noteA.public_id,
  });
  assert.equal(deleteA.response.statusCode, 200);

  for (const [calls, userId] of [
    [setupA.databaseCalls, USER_A],
    [setupB.databaseCalls, USER_B],
  ]) {
    assert.ok(calls.every(entry => entry.clientRole === 'service_role'));
    assert.ok(calls.some(entry => entry.operation === 'select'
      && entry.filters.some(filter => filter.column === 'owner_id' && filter.value === userId)));
    assert.ok(calls.some(entry => entry.operation === 'update'
      && entry.filters.some(filter => filter.column === 'owner_id' && filter.value === userId)));
    assert.ok(calls.some(entry => entry.operation === 'delete'
      && entry.filters.some(filter => filter.column === 'owner_id' && filter.value === userId)));
  }
});

test('virtual starter notes are copied into the verified owner once and remain deleted', async () => {
  const templates = [
    ['과제', '실습용 가상 과제 기록'],
    ['포트폴리오', '실습용 가상 포트폴리오 기록'],
    ['아침 리추얼', '실습용 가상 리추얼 기록'],
    ['훈련 행정 자료', '실습용 가상 행정 기록'],
  ].map(([title, content]) => ({
    public_id: randomUUID(),
    owner_id: null,
    title,
    content,
    created_at: '2026-12-07T00:00:00Z',
  }));
  const setup = makeHandler({ rows: templates });

  const firstList = await call(setup.handler, setup.token);
  assert.equal(firstList.response.statusCode, 200);
  assert.equal(firstList.response.body.length, 4);
  assert.deepEqual(firstList.response.body.map(note => note.title), [
    '과제',
    '포트폴리오',
    '아침 리추얼',
    '훈련 행정 자료',
  ]);
  assert.ok(setup.rows.filter(note => note.owner_id === USER_A).every(note => note.public_id));
  assert.equal(setup.markers.length, 1);

  for (const note of firstList.response.body) {
    const deleted = await call(setup.handler, setup.token, { method: 'DELETE', id: note.id });
    assert.equal(deleted.response.statusCode, 200);
  }
  const afterDelete = await call(setup.handler, setup.token);
  assert.deepEqual(afterDelete.response.body, []);
  assert.equal(setup.rows.filter(note => note.owner_id === USER_A).length, 0);

  const bootstrapCalls = setup.databaseCalls.filter(entry => entry.table === 'training_note_bootstrap');
  assert.ok(bootstrapCalls.length > 0);
  assert.ok(bootstrapCalls.every(entry => entry.clientRole === 'service_role'));
  const templateReads = setup.databaseCalls.filter(entry => entry.table === 'training_notes'
    && entry.operation === 'select'
    && entry.filters.some(filter => filter.column === 'owner_id' && filter.operator === 'is'
      && filter.value === null));
  assert.ok(templateReads.length > 0);
  assert.ok(templateReads.every(entry => entry.clientRole === 'service_role'));
  const templateCopies = setup.databaseCalls.filter(entry => entry.table === 'training_notes'
    && entry.operation === 'upsert');
  assert.ok(templateCopies.length > 0);
  assert.ok(templateCopies.every(entry => entry.clientRole === 'service_role'
    && entry.payloadOwnerIds.every(ownerId => ownerId === USER_A)));
  assert.ok(setup.clientContexts.every(context => context.clientRole === 'service_role'
    && !context.hasAuthorizationOverride && context.usesServerSecretKey));
});

test('client cannot choose a non-UUID public ID or inject owner fields on creation', async () => {
  const setup = makeHandler();
  const invalidId = await call(setup.handler, setup.token, {
    method: 'POST',
    body: { id: 'not-a-uuid', title: '메모', body: '내용' },
  });
  const forgedOwner = await call(setup.handler, setup.token, {
    method: 'POST',
    body: { title: '메모', body: '내용', owner_id: USER_B },
  });

  assert.equal(invalidId.response.statusCode, 400);
  assert.equal(forgedOwner.response.statusCode, 400);
  assert.equal(setup.rows.length, 0);
  assert.equal(
  setup.databaseCalls.some((entry) => entry.table === 'training_notes'),
  false
);
});
