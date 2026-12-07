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
  const response = await fetch(new URL('/api/training-notes', app), {
    redirect: 'error', signal: AbortSignal.timeout(10000),
  });
  let noteCount = 0;
  let containsNotes = false;
  try {
    const data = await response.json();
    containsNotes = Array.isArray(data.notes) && data.notes.length > 0;
    if (Array.isArray(data.notes)
        && data.notes.every(note => typeof note?.title === 'string'
          && typeof note?.content === 'string')) {
      noteCount = data.notes.length;
    }
  } catch {
    noteCount = 0;
  }
  const deniedWithoutNotes = response.status === 401 && !containsNotes;
  return [{
    attackId: 'anonymous_training_notes_read',
    expected: '비로그인 API가 메모 없이 HTTP 401로 거부',
    observed: deniedWithoutNotes
      ? '비로그인 API 거부, 메모 없음 (HTTP 401)'
      : response.ok
        ? `비로그인 API 응답 ${noteCount}건 (HTTP ${response.status})`
        : `비로그인 API 요청 실패 (HTTP ${response.status}${containsNotes ? ', 메모 포함' : ''})`,
  }];
}
