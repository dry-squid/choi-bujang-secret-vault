import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildWarRoomReport } from '../src/war-room.mjs';
import { createWarRoomHandler } from '../api/war-room.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const DEVICE_TOKEN = 'd'.repeat(43);

function makeResponse() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

test('작전실 보고서는 판정·탐지·복구 버전과 미실행 공격 시험을 구분한다', async () => {
  const report = await buildWarRoomReport();
  assert.equal(report.schema, 'aleph.war-room.report.v2');
  assert.deepEqual(report.ruleIds, ['device_registered', 'step_up_required', 'resource_zone_policy']);
  assert.equal(report.decisionChecks.length, 4);
  assert.deepEqual(report.decisionChecks.map(item => item.status), ['pass', 'pass', 'pass', 'pass']);
  assert.equal(report.decisionChecks[0].actual.decision, 'allow');
  assert.equal(report.decisionChecks[1].actual.decision, 'deny');
  assert.equal(report.decisionChecks[2].actual.decision, 'step_up');
  assert.equal(report.resourceZoneChecks.status, 'synthetic_pass');
  assert.equal(report.detection.eventCount, 121);
  assert.equal(report.detection.status, 'synthetic_pass');
  assert.equal(report.revocation.executionStatus, 'not_executed');
  assert.equal(report.recovery.status, 'hash_verified');
  assert.equal(report.recovery.liveDatabaseExport, false);
  assert.equal(report.recovery.restoreExecution, 'not_executed');
  assert.equal(report.xdr.moduleCount, 6);
  assert.equal(report.xdr.totalAlerts, 158);
  assert.equal(report.xdr.invalidResponses, 0);
  assert.equal(report.attackSuite.targetCount, 41);
  assert.equal(report.attackSuite.executedCount, 0);
  assert.equal(report.attackSuite.notExecutedCount, 41);
  assert.equal(report.attackSuite.status, 'not_executed');
  assert.match(report.privacy, /메모 제목·본문/u);
  assert.equal(JSON.stringify(report).includes('access_token'), false);
  assert.equal(JSON.stringify(report).includes('과제 기록'), false);
});

test('작전실 API는 인증되지 않은 요청을 거부한다', async () => {
  const handler = createWarRoomHandler({ env: {} });
  const response = makeResponse();
  await handler({ method: 'GET', headers: {} }, response);
  assert.equal(response.statusCode, 401);
  assert.equal(response.body.error, 'AUTHENTICATION_REQUIRED');
  assert.match(response.headers['x-request-id'], /^[0-9a-f-]{36}$/iu);
});

test('작전실 API는 로그인만 된 미승인 기기도 거부한다', async () => {
  const handler = createWarRoomHandler({
    env: { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SECRET_KEY: 'test-secret' },
    loginVerifier: async () => ({ kind: 'student', userId: USER_ID }),
  });
  const response = makeResponse();
  await handler({
    method: 'GET',
    headers: { authorization: 'Bearer synthetic-login' },
  }, response);
  assert.equal(response.statusCode, 403);
  assert.equal(response.body.error, 'DEVICE_NOT_REGISTERED');
});

test('작전실 API는 승인된 기기에서만 요약을 반환하고 요청 ID를 붙인다', async () => {
  let queriedTable = null;
  const handler = createWarRoomHandler({
    env: { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SECRET_KEY: 'test-secret' },
    loginVerifier: async () => ({ kind: 'student', userId: USER_ID }),
    clientFactory: () => ({
      from(table) {
        queriedTable = table;
        const query = {
          select() { return this; },
          eq() { return this; },
          async maybeSingle() { return { data: { id: 'approved-device', status: 'approved' }, error: null }; },
        };
        return query;
      },
    }),
    reportBuilder: async () => ({ schema: 'aleph.war-room.report.v2', attackSuite: { status: 'not_executed' } }),
  });
  const response = makeResponse();
  await handler({
    method: 'GET',
    headers: {
      authorization: 'Bearer synthetic-login',
      cookie: 'bb_device=' + DEVICE_TOKEN,
    },
  }, response);
  assert.equal(queriedTable, 'device_registrations');
  assert.equal(response.statusCode, 200);
  assert.equal(response.body.schema, 'aleph.war-room.report.v2');
  assert.match(response.body.requestId, /^[0-9a-f-]{36}$/iu);
  assert.equal(response.headers['x-request-id'], response.body.requestId);
});
