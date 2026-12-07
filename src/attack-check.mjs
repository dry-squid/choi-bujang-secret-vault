// The student changes this check as each stage adds an attack to the same app.
// Never return tokens, private keys, real names, or note bodies.
export async function runAttackChecks(config) {
  if (config.step !== 2) throw new Error('이 단계의 공격 점검을 src/attack-check.mjs에 구현해 주세요.');
  let app;
  try {
    app = new URL(config.publicAppUrl);
  } catch {
    throw new Error('aleph.config.json의 실제 배포 주소를 먼저 넣어 주세요.');
  }
  if (app.protocol !== 'https:' || app.username || app.password || app.search || app.hash
      || app.pathname !== '/' || app.hostname.endsWith('.example')) {
    throw new Error('aleph.config.json의 실제 배포 주소를 먼저 넣어 주세요.');
  }
  const noteId = '00000000-0000-4000-8000-000000000001';
  const requests = [
    { attackId: 'anonymous_training_notes_list', method: 'GET', path: '/api/training-notes' },
    { attackId: 'anonymous_training_notes_create', method: 'POST', path: '/api/training-notes' },
    { attackId: 'anonymous_training_note_read', method: 'GET', path: `/api/training-notes/${noteId}` },
    { attackId: 'anonymous_training_note_update', method: 'PUT', path: `/api/training-notes/${noteId}` },
    { attackId: 'anonymous_training_note_delete', method: 'DELETE', path: `/api/training-notes/${noteId}` },
  ];
  const attempts = [];
  for (const request of requests) {
    const response = await fetch(new URL(request.path, app), {
      method: request.method,
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    });
    attempts.push({
      attackId: request.attackId,
      expected: '비로그인 API 요청은 자료 없이 인증 거부',
      observed: `비로그인 ${request.method} HTTP ${response.status}`,
    });
  }
  return attempts;
}
