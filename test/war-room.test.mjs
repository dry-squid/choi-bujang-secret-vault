import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildWarRoomReport } from '../src/war-room.mjs';

test('작전실 보고서는 개인 데이터 없이 12단계 점검 상태를 반환한다', async () => {
  const report = await buildWarRoomReport();
  assert.equal(report.schema, 'aleph.war-room.report.v1');
  assert.equal(report.rows.length, 9);
  assert.equal(report.rows.some(row => row.stage === '12'), true);
  assert.match(report.privacy, /메모 본문/u);
  assert.equal(JSON.stringify(report).includes('access_token'), false);
});
