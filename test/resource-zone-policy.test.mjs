import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decide } from '../src/decider.mjs';
import { fixtureRequests } from '../scripts/fixture-7.mjs';

test('Stage 8 permits the owner-scoped memo route and read-only notices', async () => {
  const base = fixtureRequests().normal;
  const memo = await decide(base);
  assert.equal(memo.decision, 'allow');
  const notice = await decide({ ...base, service: 'notices', method: 'GET', path: '/notices', route: 'GET /notices' });
  assert.equal(notice.decision, 'allow');
});

test('Stage 8 denies notice writes and instructor routes', async () => {
  const base = fixtureRequests().normal;
  const noticeWrite = await decide({ ...base, service: 'notices', method: 'POST', path: '/notices', route: 'POST /notices' });
  assert.equal(noticeWrite.decision, 'deny');
  assert.equal(noticeWrite.reasonCode, 'notice_write_denied');
  const instructor = await decide({ ...base, service: 'instructor', path: '/instructor/manage', route: 'GET /instructor/:id' });
  assert.equal(instructor.decision, 'deny');
  assert.equal(instructor.reasonCode, 'instructor_zone_denied');
});

test('Stage 8 denies path traversal, query actions, and unknown routes', async () => {
  const base = fixtureRequests().normal;
  const traversal = await decide({ ...base, path: '/notes/..', route: 'GET /notes/:id' });
  assert.equal(traversal.decision, 'deny');
  const query = await decide({ ...base, queryLength: 4 });
  assert.equal(query.decision, 'deny');
  const unknown = await decide({ ...base, path: '/private/export', route: 'GET /private/:id' });
  assert.equal(unknown.decision, 'deny');
});

test('verified step-up still allows a permitted route', async () => {
  const base = fixtureRequests().suspicious;
  const result = await decide({ ...base, stepUp: { verified: true, authAgeSeconds: 45 } });
  assert.equal(result.decision, 'allow');
  assert.equal(result.reasonCode, 'approved');
});


test('Stage 10 allows only a POST restore request for one UUID memo in the notes service', async () => {
  const base = fixtureRequests().normal;
  const noteId = '11111111-1111-4111-8111-111111111111';
  const allowed = await decide({
    ...base,
    service: 'notes',
    method: 'POST',
    path: '/api/training-notes/' + noteId + '/restore',
    route: 'POST /api/training-notes/:id/restore',
  });
  assert.equal(allowed.decision, 'allow');

  const wrongMethod = await decide({
    ...base,
    service: 'notes',
    method: 'GET',
    path: '/api/training-notes/' + noteId + '/restore',
    route: 'GET /api/training-notes/:id/restore',
  });
  assert.equal(wrongMethod.decision, 'deny');

  const wrongId = await decide({
    ...base,
    service: 'notes',
    method: 'POST',
    path: '/api/training-notes/not-a-uuid/restore',
    route: 'POST /api/training-notes/:id/restore',
  });
  assert.equal(wrongId.decision, 'deny');

  const wrongService = await decide({
    ...base,
    service: 'notices',
    method: 'POST',
    path: '/api/training-notes/' + noteId + '/restore',
    route: 'POST /api/training-notes/:id/restore',
  });
  assert.equal(wrongService.decision, 'deny');
});
