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
  if (response.ok) {
    try {
      const data = await response.json();
      if (Array.isArray(data.notes)
          && data.notes.every(note => typeof note?.title === 'string'
            && typeof note?.content === 'string')) {
        noteCount = data.notes.length;
      }
    } catch {
      noteCount = 0;
    }
  }
  return [{
    attackId: 'anonymous_training_notes_read',
    expected: '비로그인 API가 가상 메모 4건을 반환',
    observed: response.ok
      ? `비로그인 API 응답 ${noteCount}건 (HTTP ${response.status})`
      : `비로그인 API 요청 실패 (HTTP ${response.status})`,
  }];
}
