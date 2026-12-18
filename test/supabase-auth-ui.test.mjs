import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');

test('브라우저는 Supabase SDK, 공개 키, 직접 Auth 호출을 포함하지 않는다', () => {
  assert.match(html, /id="email" name="email" type="email"/u);
  assert.match(html, /id="password" name="password" type="password"/u);
  assert.doesNotMatch(html, /createClient|supabase-js|sb_publishable_|signInWithPassword|onAuthStateChange|getSession\(/u);
  assert.match(html, /fetch\('\/api\/auth\/login'/u);
  assert.match(html, /fetch\('\/api\/auth\/session'/u);
  assert.match(html, /fetch\('\/api\/auth\/logout'/u);
});

test('로그인 세션은 서버 쿠키로 복구하며 사용자 화면 상태를 전환한다', () => {
  assert.match(html, /credentials: 'same-origin'/u);
  assert.match(html, /renderAuthState\(result\.user\)/u);
  assert.match(html, /loginForm\.hidden = signed/u);
  assert.match(html, /id="logout-button" type="button"[^>]*>로그아웃/u);
  assert.match(html, /loginButton\.disabled = false/u);
});

test('메모 CRUD는 Bearer 토큰 대신 same-origin 쿠키를 사용한다', () => {
  assert.doesNotMatch(html, /authorization\s*:/iu);
  assert.match(html, /sendNoteRequest\('\/api\/training-notes', 'GET'\)/u);
  assert.match(html, /sendNoteRequest\(url, method,/u);
  assert.match(html, /deleteButton\.addEventListener\('click'/u);
  assert.match(html, /requestId !== notesRequestId/u);
  assert.match(html, /if \(!Array\.isArray\(data\)\)/u);
  assert.match(html, /content\.textContent = note\.body/u);
});

test('인증된 사용자는 승인된 기기에서만 메모 생성·수정·삭제 UI를 사용할 수 있다', () => {
  assert.match(html, /id="note-form"/u);
  assert.match(html, /approvedDeviceUserId !== currentUser\.id/u);
  assert.match(html, /devicePanel\.hidden = false/u);
  assert.match(html, /result\.status === 'approved'/u);
  assert.match(html, /result\.status === 'pending'/u);
  assert.match(html, /deviceRetryButton\.addEventListener\('click'/u);
  assert.match(html, /if \(!currentUser\?\.id \|\| approvedDeviceUserId !== currentUser\.id\)/u);
  assert.match(html, /noteEditor\.hidden = false/u);
  assert.match(html, /clearNotes\('관리자 승인이 확인되기 전에는 보호 자료가 표시되지 않습니다\.'/u);
  assert.doesNotMatch(html, /noteEditor\.hidden = false; if \(user\.id === activeUserId\)/u);
});
