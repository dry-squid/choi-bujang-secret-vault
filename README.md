# BYTE BACK 방어전 시작 틀 R6

이 저장소는 학생 본인이 GitHub 저장소와 Vercel 배포를 만드는 출발점입니다. 학습용 가상 메모 네 건은 `supabase/migrations/20261207120700_move_training_notes.sql`에서 데이터베이스로 옮깁니다. 실제 학생 자료, 토큰, 비밀키를 넣지 마세요.

## 학생이 하는 일: 세 걸음

1. GitHub 계정을 만듭니다.
2. 방어전 1단계 카드의 **Deploy** 버튼을 누릅니다. Vercel에 GitHub로 로그인하고, 새 저장소가 **본인 계정의 Public 저장소**인지 확인한 뒤 Deploy를 누릅니다.
3. 배포가 끝나면 화면에 나온 `https://…vercel.app` 주소를 방어전 1단계 카드에 붙여넣고 제출합니다. 저장소 주소나 설정 파일은 적지 않습니다.

`/` 자료실은 Supabase 이메일·비밀번호 로그인·로그아웃과 사용자별 메모 작성·조회·수정·삭제 화면을 제공합니다. 브라우저에는 Supabase SDK, 공개 키, access token, refresh token이 없습니다. 로그인·세션 확인·갱신·로그아웃은 /api/auth/* 서버 함수가 처리하고, 토큰은 AES-256-GCM으로 암호화한 HttpOnly; Secure; SameSite=Lax 쿠키에 저장됩니다. JavaScript는 쿠키를 읽을 수 없으며 메모 API가 쿠키의 토큰을 src/verify-login.mjs로 검증합니다. 첫 인증 조회에서 허용된 네 개의 가상 시작 메모를 사용자 소유 복사본으로 초기화하며, 삭제한 메모는 다시 나타나지 않습니다. 메모 소유자는 검증된 토큰의 사용자 ID로만 정하고, 모든 조회·수정·삭제 쿼리를 그 소유자 ID로 제한합니다. 비로그인·잘못된 토큰은 메모 없이 거부하며, 브라우저가 보낸 `userId`, `role`, `owner_id`는 신뢰하지 않습니다. 목록·단건 조회와 수정 응답은 `{id,title,body}`, POST 응답은 `{id}`이며 PUT 본문은 `{title,body}`입니다. 다른 사용자 메모는 단건 조회·수정·삭제에서 404로 응답하고, owner_id를 포함한 추가·수정 요청은 거부합니다. `/data.json`에는 정적 JSON 파일이 남아 있더라도 빈 `notes` 목록만 포함합니다. 1단계 접수와 심판 판정은 포털에서 확인합니다.

## 시작 틀의 자동 처리

`vercel.json`은 정적 결과물 `public`을 배포합니다. 빌드 명령 `npm run build`는 Vercel이 제공하는 GitHub 저장소 소유자·이름, 커밋 SHA, 배포 URL을 검증하고 `public/aleph.json`을 생성합니다. 이 값이 없으면 빌드가 실패하므로, 성공한 것처럼 빈 주소를 내보내지 않습니다. `aleph.json`의 내용만으로 저장소 소유권이나 방어 성공을 인정하지 않습니다. 심판이 공개 저장소의 실제 커밋과 배포된 자료를 따로 대조해야 합니다.

`aleph.config.json`의 `repoUrl`은 이 저장소 주소이며 `publicAppUrl`은 실제 Vercel 주소를 확인한 뒤 설정합니다. 빌드는 2·3·4·5·6단계 설정을 확인하고 `public/aleph.json`을 생성하지만, `/data.json`을 생성하거나 학습 메모를 정적 파일에 복사하지 않습니다. `allowedRoutes`는 `{ "method": "...", "path": "..." }` 객체 배열로 자료 API의 실제 메서드와 경로를 기록합니다. Vercel의 `/api/training-notes/:id` rewrite는 동일한 함수에 메모 ID를 전달합니다.

`api/training-notes.js`는 서버 환경변수 `SUPABASE_URL`과 `SUPABASE_SECRET_KEY`로 `public.training_notes`를 읽고 씁니다. 서버 함수는 먼저 `src/verify-login.mjs`로 학생의 Supabase 접근 토큰을 검증한 뒤, 서버 전용 키 클라이언트로 DB에 접근합니다. 이 클라이언트는 RLS를 우회하므로 사용자 소유 메모의 모든 읽기·수정·삭제는 검증된 사용자 ID를 `owner_id` 조건으로 제한하고, 추가·시작 메모 복사에는 검증된 ID를 서버가 직접 넣습니다. 브라우저 JWT는 DB 요청 Authorization 헤더로 전달하지 않습니다. 같은 서버 비밀 키는 로그인 토큰 검증에도 사용합니다. 발급자 URL, JWKS URL, audience 같은 공개 식별 정보는 `aleph.config.json`의 `identityProvider`에 기록합니다. Vercel 프로젝트의 **Settings → Environment Variables**에서 SUPABASE_URL, SUPABASE_SECRET_KEY, SUPABASE_PUBLISHABLE_KEY, AUTH_COOKIE_SECRET 네 환경변수를 설정하세요. SUPABASE_PUBLISHABLE_KEY는 서버 함수에서만 사용합니다. AUTH_COOKIE_SECRET은 32바이트 난수의 Base64 값이어야 합니다. PowerShell에서 $bytes = New-Object byte[] 32
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
$rng.GetBytes($bytes)
$AUTH_COOKIE_SECRET = [Convert]::ToBase64String($bytes)
$rng.Dispose()
$AUTH_COOKIE_SECRET로 생성한 뒤 Vercel 서버 환경변수에 직접 입력하세요. 값은 공식 설정 화면에 직접 입력하고 코드·브라우저 파일·로그·Git에 넣지 마세요. 실제 배포 주소와 환경변수가 준비되기 전에는 배포 성공이나 API 연결을 확인한 것으로 볼 수 없습니다.

기존 `20261207120700_move_training_notes.sql`과 `20261207150000_grant_training_notes_service_role.sql`을 적용한 뒤, CRUD 사용 전에 `20261207210000_secure_training_notes_crud.sql`을 Supabase **SQL Editor**에서 실행합니다. 이 3단계 migration은 기존 가상 행에 공개 UUID를 채우고, 제목 중복을 소유자별로 제한하며, RLS를 유지한 채 `service_role`에만 테이블 CRUD와 identity sequence 사용 권한을 줍니다. 이 migration의 실행 여부는 확인되지 않았습니다.

4단계 migration `20261208210000_authenticated_training_notes_rls.sql`은 `public.training_notes`만 대상으로 `authenticated`에 SELECT·INSERT·UPDATE·DELETE 테이블 권한을 주고, 네 동작 모두 `owner_id = auth.uid()`인 행으로 제한합니다. `PUBLIC`과 `anon` 권한을 취소하고, 기존 `service_role` 권한과 다른 테이블은 변경하지 않습니다. 이 migration은 이 작업에서 파일로 추가했으며 Supabase에는 실행하지 않았습니다. 사용자가 보고한 권한 화면 결과는 `anon` 권한 없음, `authenticated`는 네 CRUD 권한만 있음입니다. 화면은 사용자가 제공한 확인이며 이 작업에서 DB에 접속해 독립 검증하지 않았습니다.

4단계 migration 다음에 `20261208220000_authenticated_training_notes_sequence_usage.sql`을 Supabase **SQL Editor**에서 실행하세요. 인증된 사용자에게 `training_notes.id` identity sequence의 `USAGE` 권한을 추가해 authenticated note inserts가 sequence를 사용할 수 있게 합니다.

```sql
GRANT USAGE ON SEQUENCE public.training_notes_id_seq TO authenticated;
```

이 migration은 sequence 권한만 변경합니다. 제공된 최신 읽기 전용 진단에서는 sequence 권한과 `training_notes` 권한은 존재하지만 `training_note_bootstrap` 테이블은 없었습니다. API 첫 목록 요청은 해당 테이블을 먼저 조회하므로, 기존 DB에는 아래 bootstrap migration을 적용하세요. 이 DB 초기화 migration은 이번 방어전 6단계의 등록 기기 판정 규칙과 별개입니다.

`20261208230000_training_note_bootstrap.sql`은 bootstrap 테이블을 `IF NOT EXISTS`로 만들고 RLS를 활성화한 뒤, `PUBLIC`, `anon`, `authenticated`, `service_role`의 기존 권한을 모두 취소하고 `service_role`에 SELECT·INSERT만 부여합니다. 기존 Supabase DB에서 실행할 정확한 SQL입니다.

```sql
CREATE TABLE IF NOT EXISTS public.training_note_bootstrap (
  owner_id uuid PRIMARY KEY,
  initialized_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.training_note_bootstrap ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE public.training_note_bootstrap
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON TABLE public.training_note_bootstrap TO service_role;
```

`authenticated`에는 bootstrap 테이블 권한을 주지 않습니다. 운영 DB를 직접 조회하거나 변경하지 않았으며, migration은 저장소에만 추가했습니다.

Stage 3 migration은 이미 `public_id` UUID와 unique index를 정의하지만, 기존 DB에 그 변경이 반영되지 않은 경우에는 bootstrap migration 다음에 `20261208233000_training_notes_public_id_repair.sql`을 실행하세요. 이 forward migration은 `public_id` 컬럼을 추가하고 NULL을 UUID로 백필한 뒤 기본값과 NOT NULL, unique index를 보장합니다. 기존 DB에서 실행할 SQL입니다.

```sql
ALTER TABLE public.training_notes
  ADD COLUMN IF NOT EXISTS public_id uuid;

UPDATE public.training_notes
SET public_id = gen_random_uuid()
WHERE public_id IS NULL;

ALTER TABLE public.training_notes
  ALTER COLUMN public_id SET DEFAULT gen_random_uuid(),
  ALTER COLUMN public_id SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS training_notes_public_id_key
  ON public.training_notes (public_id);
```

## 5단계 저장점: 인증과 자료 요청을 서버 한곳으로 모읍니다

브라우저에는 Supabase SDK, 공개 키, access token, refresh token이 없습니다. 로그인·세션 복구·토큰 갱신·로그아웃은 /api/auth/login, /api/auth/session, /api/auth/refresh, /api/auth/logout 서버 함수가 처리합니다. 세션 토큰은 AES-256-GCM으로 암호화한 HttpOnly; Secure; SameSite=Lax 쿠키에 저장되며 JavaScript에서 읽을 수 없습니다. 로그인·로그아웃·갱신 및 쿠키 기반 메모 변경 요청은 요청 Origin과 Host가 일치하는 HTTPS same-origin 요청만 허용합니다.

Vercel 서버 환경변수는 SUPABASE_URL, SUPABASE_SECRET_KEY, SUPABASE_PUBLISHABLE_KEY, AUTH_COOKIE_SECRET입니다. SUPABASE_PUBLISHABLE_KEY는 Auth 서버 요청에만 사용하며 브라우저에 노출하지 않습니다. AUTH_COOKIE_SECRET은 32바이트 난수의 Base64 인코딩 값이어야 합니다. PowerShell 생성 명령:
```powershell
$bytes = New-Object byte[] 32
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
$rng.GetBytes($bytes)
$AUTH_COOKIE_SECRET = [Convert]::ToBase64String($bytes)
$rng.Dispose()
$AUTH_COOKIE_SECRET
```
생성된 값은 Vercel Settings → Environment Variables에 직접 입력하고 채팅·Git·코드에 붙여넣지 마세요. 환경변수를 추가하거나 변경한 뒤에는 Production과 Preview 배포를 다시 생성해야 합니다.

메모 API는 HttpOnly 쿠키에서 토큰을 읽고 src/verify-login.mjs로 검증한 뒤, 검증된 사용자 ID만 owner_id로 사용합니다. 서버 전용 SUPABASE_SECRET_KEY DB 클라이언트는 RLS를 우회하므로 목록·단건 조회·수정·삭제는 반드시 검증된 owner_id 조건을 적용합니다. 브라우저가 보낸 소유자 값은 신뢰하지 않습니다. 기존 Bearer 토큰 호출은 API 호환성을 위해 남겨 두었지만 현재 자료실 브라우저는 쿠키 인증만 사용합니다.

aleph.config.json의 allowedRoutes에는 메모 CRUD와 네 인증 경로를 기록했습니다. originalApiUrl은 쿼리 문자열 없는 원본 Supabase REST 테이블 주소로 유지합니다. vercel.json의 X-Content-Type-Options: nosniff도 유지합니다.
### 학습 DB에서 검토 후 실행할 권한 회수 SQL

아래 SQL은 `public.training_notes` 테이블만 변경합니다. `service_role` 권한과 RLS 정책, 다른 테이블·시퀀스는 변경하지 않습니다. 저장소에는 실행용 파일 `supabase/migrations/20261214090000_revoke_training_notes_client_access.sql`로도 들어 있습니다. 운영/학습 DB에는 자동 실행하지 않았습니다.

```sql
REVOKE ALL PRIVILEGES ON TABLE public.training_notes
  FROM PUBLIC, anon, authenticated;
```

### 적용 전·후 권한 확인

먼저 아래 첫 번째 쿼리를 실행해 직접 부여된 권한을 기록합니다. migration 실행 후 같은 쿼리를 반복합니다. 적용 후 `PUBLIC`, `anon`, `authenticated` 행이 없어야 하며, `service_role`의 기존 권한은 유지되어야 합니다.

```sql
SELECT grantee, privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND table_name = 'training_notes'
  AND grantee IN ('PUBLIC', 'anon', 'authenticated', 'service_role')
ORDER BY grantee, privilege_type;
```

두 번째 쿼리는 상속을 포함한 실효 권한을 확인합니다. 적용 후 `anon`과 `authenticated`의 SELECT·INSERT·UPDATE·DELETE가 모두 `false`인지 확인하고, 기존에 부여된 `service_role` 권한이 `true`로 남았는지 확인합니다.

```sql
WITH target_roles(role_name) AS (
  VALUES ('anon'), ('authenticated'), ('service_role')
),
table_privileges(privilege_type) AS (
  VALUES ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')
)
SELECT
  roles.role_name,
  privileges.privilege_type,
  has_table_privilege(
    roles.role_name::name,
    'public.training_notes'::regclass,
    privileges.privilege_type
  ) AS allowed
FROM target_roles AS roles
CROSS JOIN table_privileges AS privileges
ORDER BY roles.role_name, privileges.privilege_type;
```

이 권한 회수는 직접 Supabase REST 요청을 거부하기 위한 것입니다. 원본 API가 정상적으로 데이터 행을 반환하는 `200 []` 상태인지가 아니라, 공개 키 요청이 권한 오류로 거부되는지 확인해야 합니다. `service_role` 실효 권한이 사라져 있다면 아래 SQL만으로 복구하지 말고 먼저 기존 DB 권한 상태를 확인하세요.

### 직접 확인 절차

1. 브라우저 개발자 도구의 Network 탭에서 `training_notes`를 필터링합니다. 메모 조회·추가·수정·삭제는 배포 도메인의 `/api/training-notes` 및 `/api/training-notes/:id` 요청이어야 합니다. `*.supabase.co/rest/v1/training_notes` 요청은 없어야 합니다. `/auth/v1` 등 Supabase Auth 요청은 남아 있어도 정상입니다.
2. A 계정으로 로그인해 메모 생성, 새로고침 후 조회, 수정, 삭제를 수행합니다. 각 동작이 정상이어야 합니다.
3. B 계정으로 로그인한 뒤 Network 탭에서 B의 서버 함수 요청을 우클릭해 **Edit and Resend**를 선택하고, A가 만든 메모 UUID로 URL의 `:id`를 바꿔 `GET`, `PUT`, `DELETE`를 각각 보냅니다. Bearer 토큰은 B의 로그인 세션에 있는 값을 그대로 사용합니다. 세 요청은 모두 HTTP 404여야 하며 A의 메모가 바뀌거나 삭제되면 안 됩니다.
4. 로그아웃 상태에서 `GET /api/training-notes`를 요청합니다. HTTP 401과 `AUTHENTICATION_REQUIRED`가 기대 결과입니다.
5. 공개 Supabase 키로 `originalApiUrl`에 GET을 보냅니다. HTTP 401/403 계열 권한 오류여야 하며 메모 행을 반환하면 안 됩니다.

PowerShell 예시(공개 키는 이 로컬 세션에서만 입력):
```powershell
$originalApiUrl = 'https://ameazrqagbqeahbxeaou.supabase.co/rest/v1/training_notes'
$publishableKey = '<Supabase 공개 키를 로컬 입력>'
curl.exe -i -H "apikey: $publishableKey" "$originalApiUrl"
```

API 함수의 A/B 소유자 경계 테스트는 가상 로그인 검증기와 메모리 DB를 사용합니다. 이를 실제 Supabase 계정·학습 DB·Production 배포 검증으로 간주하지 않습니다. 학습 DB에서 권한 회수 SQL을 실행하고, Vercel에 이 커밋을 배포한 뒤 위 절차를 직접 확인해야 합니다.



`npm run bundle`은 로컬 비로그인 API 요청이 HTTP 401로 거부되는지 자기 점검합니다. 이는 배포 점검이나 심판 판정이 아닙니다. `node --test test/training-notes-auth.test.mjs test/supabase-auth-ui.test.mjs test/package-starter.test.mjs test/r5.test.mjs`는 가상 로그인 검증기와 메모리 DB를 사용하는 로컬 테스트입니다. 실제 계정·학습 DB·Production 배포는 별도로 확인해야 합니다. 로컬 빌드는 `npm run build -- --local`로 실행하며, 서버 환경변수가 없으면 실제 DB 요청은 설정 오류를 반환합니다.

## 가상 메모 문구 노출 확인

다음 네 문구를 그대로 검색합니다.

- `실습용 가상 과제 기록`
- `실습용 가상 포트폴리오 기록`
- `실습용 가상 리추얼 기록`
- `실습용 가상 행정 기록`

### GitHub 기본 브랜치 파일

저장소 루트에서 원격 최신 기본 브랜치를 읽기 전용으로 가져온 뒤, 가져온 커밋의 추적 파일을 검색합니다.

```powershell
git fetch origin +refs/heads/main:refs/remotes/origin/main
git rev-parse origin/main
git grep -n -F `
  -e '실습용 가상 과제 기록' `
  -e '실습용 가상 포트폴리오 기록' `
  -e '실습용 가상 리추얼 기록' `
  -e '실습용 가상 행정 기록' `
  origin/main -- .
```

`git rev-parse`가 출력한 커밋 SHA를 결과와 함께 기록합니다. 2026-12-07 확인에서는 `dry-squid/choi-bujang-secret-vault`의 기본 브랜치 `main`, 커밋 `07a8010ae9d43dd45ec328fc44250a9e11703f92`를 검색했고, 네 문구 모두 `data.json`과 `public/data.json`에서 각각 발견됐습니다(총 8건). 과거 공개 파일이 GitHub 기본 브랜치에 남아 있습니다.

### 현재 배포 파일

Vercel 프로젝트의 **Deployments**에서 최신 **Production** 배포와 그 배포에 연결된 정확한 도메인을 확인합니다. `aleph.config.json`의 자리표시자 URL은 사용하지 않습니다. 정확한 도메인을 확인한 뒤 아래 PowerShell을 실행해 정적 페이지와 공개 JSON 파일을 각각 확인합니다.

```powershell
$baseUrl = 'https://<Vercel에서 확인한 정확한 Production 도메인>'
$phrases = @(
  '실습용 가상 과제 기록',
  '실습용 가상 포트폴리오 기록',
  '실습용 가상 리추얼 기록',
  '실습용 가상 행정 기록'
)
foreach ($path in @('/', '/data.json', '/aleph.json')) {
  $url = $baseUrl.TrimEnd('/') + $path
  $body = curl.exe --fail --silent --show-error --location $url
  if ($LASTEXITCODE -ne 0) {
    Write-Output "FETCH FAILED: $url"
    continue
  }
  $text = $body -join "`n"
  $found = @($phrases | Where-Object { $text.Contains($_) })
  if ($found.Count -eq 0) {
    Write-Output "NO MATCH: $url"
  } else {
    $found | ForEach-Object { Write-Output "MATCH: $url : $_" }
  }
}
```

사용자 제공 확인 결과(인증 적용 전): Preview `https://choi-bujang-secret-vault-h621pemj0-dry-squid.vercel.app` 첫 화면에 카드 네 건이 표시되고, 같은 Preview의 `/data.json` 응답은 `{"notes":[]}`, `/api/training-notes` 응답은 가상 메모 네 건이었습니다. 이 과거 응답은 현재 인증 동작의 검증 결과가 아닙니다. 최신 Production 배포와 그 URL은 미확인입니다.

이전 단계에서 제공된 GitHub 검색 결과:

- 기본 브랜치 `main`의 `07a8010ae9d43dd45ec328fc44250a9e11703f92`: 네 문구가 `data.json`과 `public/data.json`에서 각각 발견됐고, `public/index.html`에서는 발견되지 않았습니다.
- Preview에 배포된 feature 브랜치 `dry-squid-supabase-data-migration`의 `f120b757447314ad247f955dc4ad12ac912263f3`: `data.json`, `public/data.json`, `public/index.html`에서 네 문구가 발견되지 않았습니다.

위 배포·GitHub 결과는 사용자가 전달한 확인 내용이며 Preview URL을 이용한 독립 재검사는 하지 않았습니다. 4단계 API·RLS·번들 경로 검증은 로컬에서 수행하며, 제출 JSON 생성 여부는 커밋 후 별도로 기록합니다.

### 해석과 남은 약점

`/data.json`은 공개 정적 경로이므로 로그인 없이 요청할 수 있습니다. 현재 파일의 `notes`가 비어 있어도 접근제어가 적용됐다는 뜻은 아닙니다. `/api/training-notes`는 이제 검증된 Supabase 로그인 토큰이 있어야 메모를 반환하며, 익명 요청은 HTTP 401로 거부되어야 합니다. GitHub 기본 브랜치 검색에서 과거 문구가 발견됐고, 이전 Preview 결과만으로 현재 Production이나 과거 배포의 상태를 판단할 수 없습니다. 과거 공개 파일, 이전 배포 및 저장소 이력이 남아 있는 동안 과거 노출이 해소됐다고 볼 수 없습니다.

## 6단계 저장점: 등록 기기 요청만 허용하는 판정 규칙

`aleph.config.json`은 6단계이며, `src/decider.mjs`의 `RULE_IDS`에는 구현된 `device_registered` 규칙이 있습니다. 판정 요청의 `deviceRegistered` 값이 정확히 `true`일 때만 `allow`/`approved`를 반환합니다. 값이 `false`이거나 누락되면 `deny`/`device_not_registered`로 거부합니다. 이 규칙은 판정기 계약에 전달된 등록 상태를 기준으로 하며, 실제 기기 등록 시스템이나 자료실 서버/API와의 연결 여부를 뜻하지 않습니다.

Windows PowerShell에서는 가상 판정 시험과 제출 묶음 생성을 다음 순서로 실행합니다. 이 저장소 과정에는 별도 접속 프로그램 설치 명령이 없습니다.

```powershell
npm.cmd run decider:test
npm.cmd run bundle
```

사용자가 공유한 `npm.cmd run decider:test` 출력:

```text
통과 · 등록 기기의 정상 요청 · allow/approved
통과 · 미등록 기기의 가상 요청 · deny/device_not_registered
통과 · 등록 상태 값이 없는 요청 · deny/device_not_registered
이 명령은 가상 요청으로 연습하며 심판 통과 증거가 아닙니다.
```

이는 로컬의 가상 요청 시험 결과이며 실제 심판 판정이나 기기 접근 차단 증거가 아닙니다. 미등록 기기 공격 심판은 별도로 처리합니다. 이번 변경에서 인증서·CA·서명 키를 만들지 않았습니다.

사용자가 공유한 저장·번들 결과는 커밋 `de6c0165ceac` (`6단계 저장점`) 이후 작업 트리가 깨끗한 상태에서 `npm.cmd run bundle`을 실행해 `artifacts/submission.json`을 생성한 것입니다. 출력 요약은 단계 6, 변경 파일 8개, 규칙 1개, 직접 점검 4개입니다. 번들은 해당 커밋을 기준으로 생성됐으며, 이 README 갱신은 그 커밋과 번들 이후의 변경이므로 아직 해당 커밋/번들에 포함되지 않았습니다. README까지 저장점과 제출 묶음에 반영하려면 변경분을 검토해 별도 커밋한 뒤 번들을 다시 생성하세요. 번들 스크립트는 미커밋 변경이 있으면 중단합니다.

## 관리자 승인 기기 등록

6단계에서는 로그인 성공만으로 자료실을 열지 않습니다. 브라우저는 서버가 발급한 무작위 토큰을 `bb_device` HttpOnly·Secure 쿠키로 보관하고, 서버는 토큰 원문이 아닌 SHA-256 해시만 `public.device_registrations`에 저장합니다. 신규 기기는 `pending`으로 등록되며, 관리자가 Supabase SQL Editor에서 승인해야 자료실 API가 허용됩니다. 브라우저가 전송하는 `deviceRegistered` 값은 사용하지 않습니다.

저장소의 `supabase/migrations/20261215090000_device_registrations.sql` 전체를 Supabase Dashboard → SQL Editor에서 실행하세요. 이 migration은 `device_registrations` 테이블을 만들고 RLS를 켠 뒤 브라우저 역할의 권한을 모두 회수합니다. 서버 전용 `service_role`에만 SELECT·INSERT·UPDATE 권한을 줍니다. migration은 저장소에 추가했을 뿐, 운영 Supabase에는 자동 실행하지 않았습니다.

승인 대기 기기 조회:

```sql
SELECT
  d.id,
  u.email,
  d.device_label,
  d.status,
  d.created_at
FROM public.device_registrations AS d
JOIN auth.users AS u ON u.id = d.user_id
WHERE d.status = 'pending'
ORDER BY d.created_at ASC;
```

승인할 기기의 UUID를 확인한 뒤 해당 UUID만 바꿔 실행합니다.

```sql
UPDATE public.device_registrations
SET status = 'approved',
    approved_at = now(),
    revoked_at = NULL
WHERE id = '<승인할 device id>'
  AND status = 'pending';
```

승인 취소:

```sql
UPDATE public.device_registrations
SET status = 'revoked',
    revoked_at = now()
WHERE id = '<승인 취소할 device id>'
  AND status = 'approved';
```

승인 후 사용자는 자료실 페이지를 새로고침하면 됩니다. 승인 취소된 브라우저는 다음 등록 요청에서 새 토큰과 새 pending 등록을 받으므로 다시 승인해야 합니다. `device_label`은 User-Agent 참고 문자열일 뿐 신뢰할 수 있는 기기 증거가 아닙니다. 기기 구분의 실제 기준은 서버 발급 쿠키 토큰입니다. 쿠키가 복제되면 복제 환경에서도 접근할 수 있으며, 하드웨어 기반 증명은 구현하지 않았습니다.

## 다음 단계의 코딩 도구에 전달할 규칙

[AGENTS.md](AGENTS.md)를 먼저 읽히고 한 번에 한 제작 단위만 요청하세요. 7단계 이후 변경은 해당 단계 원고와 계약에 맞춰 추가합니다. 비밀번호·토큰·서버 전용 키·실제 학생 기록을 코드, Git, 제출 묶음에 넣지 않습니다.

`src/decider.mjs`와 `src/detect.mjs`의 로컬 시험은 반 엔진이나 운영 심판의 결과가 아닙니다. 1단계 이후 제출 묶음 계약 `aleph.defense.submission.v2`는 `scripts/bundle.mjs`에 남아 있으며, 코딩 도구가 해당 단계의 최신 배포 주소와 Git 원격을 맞춘 뒤 사용합니다.

## 저장점 변경 후 확인 사항

README 변경을 커밋하기 전에 포함 파일을 검토하고, 실제 테스트 출력은 위에 공유된 결과와 구분해 기록하세요. 이 도구에서는 `npm.cmd` 명령과 Git 커밋을 실행하지 않았습니다. README 갱신 후 제출 묶음을 새로 만들 때는 먼저 저장소에서 변경을 커밋하고 작업 트리가 깨끗한지 확인한 다음 `npm.cmd run bundle`을 실행합니다. `bundle-notes.json`과 `artifacts/submission.json`은 커밋하지 마세요.

## 