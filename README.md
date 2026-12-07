# BYTE BACK 방어전 시작 틀 R5

이 저장소는 학생 본인이 GitHub 저장소와 Vercel 배포를 만드는 출발점입니다. 학습용 가상 메모 네 건은 `supabase/migrations/20261207120700_move_training_notes.sql`에서 데이터베이스로 옮깁니다. 실제 학생 자료, 토큰, 비밀키를 넣지 마세요.

## 학생이 하는 일: 세 걸음

1. GitHub 계정을 만듭니다.
2. 방어전 1단계 카드의 **Deploy** 버튼을 누릅니다. Vercel에 GitHub로 로그인하고, 새 저장소가 **본인 계정의 Public 저장소**인지 확인한 뒤 Deploy를 누릅니다.
3. 배포가 끝나면 화면에 나온 `https://…vercel.app` 주소를 방어전 1단계 카드에 붙여넣고 제출합니다. 저장소 주소나 설정 파일은 적지 않습니다.

`/` 자료실은 Supabase Auth 로그인 후 `/api/training-notes` 서버 API에서 학습용 가상 메모 네 건을 받아 표시합니다. API는 `Authorization` 헤더의 Supabase access token을 `src/verify-login.mjs`로 검증하고, 인증되지 않은 요청에는 자료를 반환하지 않습니다. API는 지정된 가상 메모만 허용하며 `/data.json`에는 빈 `notes` 목록만 포함합니다. 1단계 접수와 심판 판정은 포털에서 확인합니다.

첫 화면에는 별도의 Supabase Auth 이메일·비밀번호 로그인과 로그아웃 상태가 표시됩니다. 로그인하면 SDK가 제공한 access token을 `/api/training-notes`에 보내고, 로그아웃하면 기록 화면을 숨깁니다. 프로젝트 URL과 publishable key는 `public/index.html`의 `SUPABASE_URL` 및 `SUPABASE_PUBLISHABLE_KEY` 상수에서 설정합니다. `aleph.config.json`의 `identityProvider`에는 검증에 쓰는 Supabase issuer, `authenticated` audience, JWKS URL을 둡니다. 비밀키는 `SUPABASE_SECRET_KEY` 서버 환경변수로만 설정합니다.

## 시작 틀의 자동 처리

`vercel.json`은 정적 결과물 `public`을 배포합니다. 빌드 명령 `npm run build`는 Vercel이 제공하는 GitHub 저장소 소유자·이름, 커밋 SHA, 배포 URL을 검증하고 `public/aleph.json`을 생성합니다. 이 값이 없으면 빌드가 실패하므로, 성공한 것처럼 빈 주소를 내보내지 않습니다. `aleph.json`의 내용만으로 저장소 소유권이나 방어 성공을 인정하지 않습니다. 심판이 공개 저장소의 실제 커밋과 배포된 자료를 따로 대조해야 합니다.

`aleph.config.json`의 `repoUrl`은 이 저장소 주소이며 `publicAppUrl`은 실제 Vercel 주소를 확인한 뒤 설정합니다. 빌드는 2단계 설정을 확인하고 `public/aleph.json`을 생성하지만, `/data.json`을 생성하거나 학습 메모를 정적 파일에 복사하지 않습니다.

`api/training-notes.js`는 Supabase access token이 검증된 뒤에만 서버 환경변수 `SUPABASE_URL`과 `SUPABASE_SECRET_KEY`로 `public.training_notes`를 읽어 지정된 네 가상 메모를 반환합니다. Vercel 프로젝트의 **Settings → Environment Variables**에서 두 변수를 설정하세요. `SUPABASE_SECRET_KEY`는 공식 설정 화면에만 입력하고 코드·브라우저 파일·로그·Git에 넣지 마세요. API에는 HTTPS로 직접 요청할 수 있지만 토큰이 없거나 유효하지 않으면 자료를 반환하지 않습니다.

기존 `20261207120700_move_training_notes.sql`을 실행한 뒤에도 API의 읽기가 실패하면 `has_table_privilege('service_role', 'public.training_notes', 'SELECT')` 확인 결과가 `false`인지 점검하세요. 이미 실행한 migration을 수정하거나 다시 실행하지 말고, 새 `supabase/migrations/20261207150000_grant_training_notes_service_role.sql`을 Supabase **SQL Editor**에서 실행합니다. 이 migration은 RLS를 계속 켜 두고 `PUBLIC`, `anon`, `authenticated`, `service_role`의 테이블 권한을 먼저 모두 철회한 뒤 `service_role`에만 `SELECT`를 부여합니다. 2026-12-07 사용자 제공 Supabase 화면에서 migration 실행 성공, `service_role` SELECT `true`, `anon` 및 `authenticated` SELECT `false`, RLS `true`를 확인했습니다.

`npm run bundle`의 자기 점검은 `/api/training-notes`를 비로그인으로 요청해 실제 HTTP 상태와 반환 자료 건수만 기록합니다. 이는 심판 판정이 아닙니다. 로컬에서 정적 파일을 빌드할 때는 `npm run build -- --local`을 사용합니다. 로컬 빌드는 Vercel 배포나 심판 접수를 증명하지 않으며, 서버 환경변수가 없으면 자료 API는 설정 오류를 반환합니다.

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

2026-12-07 사용자 제공 확인 결과(인증 적용 전): Preview `https://choi-bujang-secret-vault-h621pemj0-dry-squid.vercel.app` 첫 화면에 카드 네 건이 표시되고, 같은 Preview의 `/data.json` 응답은 `{"notes":[]}`, `/api/training-notes` 응답은 가상 메모 네 건입니다. 이 관찰은 API 토큰 검증을 적용하기 전 상태입니다.

같은 날짜에 제공된 GitHub 검색 결과:

- 기본 브랜치 `main`의 `07a8010ae9d43dd45ec328fc44250a9e11703f92`: 네 문구가 `data.json`과 `public/data.json`에서 각각 발견됐고, `public/index.html`에서는 발견되지 않았습니다.
- Preview에 배포된 feature 브랜치 `dry-squid-supabase-data-migration`의 `f120b757447314ad247f955dc4ad12ac912263f3`: `data.json`, `public/data.json`, `public/index.html`에서 네 문구가 발견되지 않았습니다.

위 배포·GitHub 결과는 사용자가 전달한 확인 내용이며 Preview URL을 이용한 독립 재검사는 하지 않았습니다. 이 저장소에서 `npm run test:package` 4/4 통과 및 `npm run build -- --local` 완료는 사용자 제공 결과입니다. `npm run bundle`은 이 작업 환경에서 실행을 시도했지만 `npm` 명령을 찾지 못해 스크립트가 시작되지 않았고 제출 JSON은 생성되지 않았습니다.

### 해석과 남은 약점

`/data.json`은 공개 정적 경로이므로 로그인 없이 요청할 수 있으며, 빈 `notes` 목록은 그 경로의 접근제어를 뜻하지 않습니다. 현재 `/api/training-notes`는 Supabase access token을 검증하지만, 이전 Preview·GitHub 커밋의 공개 흔적은 별도로 남을 수 있습니다. 과거 공개 파일과 배포 상태는 현재 API 검증과 구분해 확인하세요.

## 다음 단계의 코딩 도구에 전달할 규칙

[AGENTS.md](AGENTS.md)를 먼저 읽히고 한 번에 한 제작 단위만 요청하세요. 이후 단계의 로그인, 허용 경로, 5단계의 원본 API 주소, 6단계 이후 정책 규칙은 해당 단계 원고와 계약에 맞춰 추가합니다. 비밀번호·토큰·서버 전용 키·실제 학생 기록을 코드, Git, 제출 묶음에 넣지 않습니다.

`src/decider.mjs`와 `src/detect.mjs`의 로컬 시험은 반 엔진이나 운영 심판의 결과가 아닙니다. 1단계 이후 제출 묶음 계약 `aleph.defense.submission.v2`는 `scripts/bundle.mjs`에 남아 있으며, 코딩 도구가 해당 단계의 최신 배포 주소와 Git 원격을 맞춘 뒤 사용합니다.
