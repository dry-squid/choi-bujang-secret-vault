import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');

test('자료실 로그인 폼은 이메일·비밀번호 입력과 SDK 로그인을 제공한다', () => {
  assert.match(html, /id="email" name="email" type="email"/u);
  assert.match(html, /id="password" name="password" type="password"/u);
  assert.match(html, /import \{ createClient \} from 'https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@2\.117\.2\/\+esm'/u);
  assert.match(html, /supabase\.auth\.signInWithPassword\(\{\s*email: formData\.get\('email'\),\s*password: formData\.get\('password'\),\s*\}\)/u);
});

test('인증 세션에 따라 로그인·로그아웃 화면 상태를 전환한다', () => {
  assert.match(html, /supabase\.auth\.onAuthStateChange\(\(_event, session\) => \{\s*renderAuthState\(session\);/u);
  assert.match(html, /loginForm\.hidden = isSignedIn;\s*signedIn\.hidden = !isSignedIn;/u);
  assert.match(html, /id="logout-button" type="button">로그아웃/u);
  assert.match(html, /supabase\.auth\.signOut\(\)/u);
  assert.match(html, /supabase\.auth\.getSession\(\)/u);
  assert.match(html, /id="login-button" type="submit" disabled/u);
  assert.match(html, /loginButton\.disabled = false;/u);
});

test('로그아웃 상태는 메모를 비우고 로그인 토큰을 API에 전달한다', () => {
  assert.match(html, /로그인 실패: \$\{error\.message\}/u);
  assert.match(html, /로그인 상태를 확인하지 못했습니다: \$\{sessionError\.message\}/u);
  assert.match(html, /<ul id="notes" aria-live="polite" hidden><\/ul>/u);
  assert.match(html, /if \(typeof accessToken !== 'string' \|\| !accessToken\) \{\s*activeAccessToken = null;\s*clearNotes\(/u);
  assert.match(html, /authorization: `Bearer \$\{accessToken\}`/u);
  assert.match(html, /if \(requestId !== notesRequestId\) return;/u);
  assert.match(html, /if \(!Array\.isArray\(data\)\) throw new Error\('학습 자료 형식이 올바르지 않습니다\.'\)/u);
  assert.match(html, /content\.textContent = note\.body;/u);
});

test('브라우저는 메모 자료 CRUD를 서버 함수로 보내고 Supabase 직접 테이블 호출을 하지 않는다', () => {
  assert.doesNotMatch(html, /supabase\.from\s*\(/u);
  assert.match(html, /sendNoteRequest\('\/api\/training-notes', 'GET'/u);
  assert.match(html, /sendNoteRequest\(url, method, accessToken/u);
  assert.match(html, /sendNoteRequest\(`\/api\/training-notes\/\$\{encodeURIComponent\(id\)\}`, 'DELETE'/u);
});

test('인증된 사용자는 본인 메모를 생성·수정·삭제할 수 있다', () => {
  assert.match(html, /id="note-form"/u);
  assert.match(html, /sendNoteRequest\(url, method, accessToken, \{/u);
  assert.match(html, /const method = id \? 'PUT' : 'POST';/u);
  assert.match(html, /`\/api\/training-notes\/\$\{encodeURIComponent\(id\)\}` : '\/api\/training-notes'/u);
  assert.match(html, /deleteButton\.addEventListener\('click', \(\) => \{ void deleteNote\(note\.id\); \}\)/u);
  assert.match(html, /sendNoteRequest\(`\/api\/training-notes\/\$\{encodeURIComponent\(id\)\}`, 'DELETE'/u);
  assert.match(html, /authorization: `Bearer \$\{accessToken\}`/u);
});
