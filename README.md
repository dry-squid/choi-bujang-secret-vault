# BYTE BACK 방어전 시작 틀 R5

이 저장소는 학생 본인이 GitHub 저장소와 Vercel 배포를 만드는 출발점입니다. 학습용 가상 메모 네 건은 `supabase/migrations/20261207120700_move_training_notes.sql`에서 데이터베이스로 옮깁니다. 실제 학생 자료, 토큰, 비밀키를 넣지 마세요.

## 학생이 하는 일: 세 걸음

1. GitHub 계정을 만듭니다.
2. 방어전 1단계 카드의 **Deploy** 버튼을 누릅니다. Vercel에 GitHub로 로그인하고, 새 저장소가 **본인 계정의 Public 저장소**인지 확인한 뒤 Deploy를 누릅니다.
3. 배포가 끝나면 화면에 나온 `https://…vercel.app` 주소를 방어전 1단계 카드에 붙여넣고 제출합니다. 저장소 주소나 설정 파일은 적지 않습니다.

`/` 자료실은 Supabase 이메일·비밀번호 로그인·로그아웃과 사용자별 메모 작성·조회·수정·삭제 화면을 제공합니다. 브라우저는 로그인 세션의 접근 토큰만 `/api/training-notes`로 보내며, 서버가 변경하지 않은 `src/verify-login.mjs`로 토큰을 확인합니다. 첫 인증 조회에서 허용된 네 개의 가상 시작 메모를 사용자 소유 복사본으로 초기화하며, 삭제한 메모는 다시 나타나지 않습니다. 메모 소유자는 검증된 토큰의 사용자 ID로만 정하고, 모든 조회·수정·삭제 쿼리를 그 소유자 ID로 제한합니다. 비로그인·잘못된 토큰은 메모 없이 거부하며, 브라우저가 보낸 `userId`, `role`, `owner_id`는 신뢰하지 않습니다. 목록·단건 조회와 수정 응답은 `{id,title,body}`, POST 응답은 `{id}`이며 PUT 본문은 `{title,body}`입니다. 다른 사용자 메모는 단건 조회·수정·삭제에서 404로 응답하고, owner_id를 포함한 추가·수정 요청은 거부합니다. `/data.json`에는 정적 JSON 파일이 남아 있더라도 빈 `notes` 목록만 포함합니다. 1단계 접수와 심판 판정은 포털에서 확인합니다.

## 시작 틀의 자동 처리

`vercel.json`은 정적 결과물 `public`을 배포합니다. 빌드 명령 `npm run build`는 Vercel이 제공하는 GitHub 저장소 소유자·이름, 커밋 SHA, 배포 URL을 검증하고 `public/aleph.json`을 생성합니다. 이 값이 없으면 빌드가 실패하므로, 성공한 것처럼 빈 주소를 내보내지 않습니다. `aleph.json`의 내용만으로 저장소 소유권이나 방어 성공을 인정하지 않습니다. 심판이 공개 저장소의 실제 커밋과 배포된 자료를 따로 대조해야 합니다.

`aleph.config.json`의 `repoUrl`은 이 저장소 주소이며 `publicAppUrl`은 실제 Vercel 주소를 확인한 뒤 설정합니다. 빌드는 2·3·4단계 설정을 확인하고 `public/aleph.json`을 생성하지만, `/data.json`을 생성하거나 학습 메모를 정적 파일에 복사하지 않습니다. `allowedRoutes`는 `{ "method": "...", "path": "..." }` 객체 배열로 자료 API의 실제 메서드와 경로를 기록합니다. Vercel의 `/api/training-notes/:id` rewrite는 동일한 함수에 메모 ID를 전달합니다.

`api/training-notes.js`는 서버 환경변수 `SUPABASE_URL`과 `SUPABASE_SECRET_KEY`로 `public.training_notes`를 읽습니다. 같은 서버 비밀 키는 `src/verify-login.mjs`가 Supabase 접근 토큰을 확인할 때도 사용합니다. 발급자 URL, JWKS URL, audience 같은 공개 식별 정보는 `aleph.config.json`의 `identityProvider`에 기록합니다. Vercel 프로젝트의 **Settings → Environment Variables**에서 두 환경변수를 설정하세요. 값은 공식 설정 화면에 직접 입력하고 코드·브라우저 파일·로그·Git에 넣지 마세요. 실제 배포 주소와 환경변수가 준비되기 전에는 배포 성공이나 API 연결을 확인한 것으로 볼 수 없습니다.

기존 `20261207120700_move_training_notes.sql`과 `20261207150000_grant_training_notes_service_role.sql`을 적용한 뒤, CRUD 사용 전에 `20261207210000_secure_training_notes_crud.sql`을 Supabase **SQL Editor**에서 실행합니다. 이 3단계 migration은 기존 가상 행에 공개 UUID를 채우고, 제목 중복을 소유자별로 제한하며, RLS를 유지한 채 `service_role`에만 테이블 CRUD와 identity sequence 사용 권한을 줍니다. 이 migration의 실행 여부는 확인되지 않았습니다.

4단계 migration `20261208210000_authenticated_training_notes_rls.sql`은 `public.training_notes`만 대상으로 `authenticated`에 SELECT·INSERT·UPDATE·DELETE 테이블 권한을 주고, 네 동작 모두 `owner_id = auth.uid()`인 행으로 제한합니다. `PUBLIC`과 `anon` 권한을 취소하고, 기존 `service_role` 권한과 다른 테이블은 변경하지 않습니다. 이 migration은 이 작업에서 파일로 추가했으며 Supabase에는 실행하지 않았습니다. 사용자가 보고한 권한 화면 결과는 `anon` 권한 없음, `authenticated`는 네 CRUD 권한만 있음입니다. 화면은 사용자가 제공한 확인이며 이 작업에서 DB에 접속해 독립 검증하지 않았습니다.

4단계 migration 다음에 `20261208220000_authenticated_training_notes_sequence_usage.sql`을 Supabase **SQL Editor**에서 실행하세요. 인증된 사용자에게 `training_notes.id` identity sequence의 `USAGE` 권한을 추가해 authenticated note inserts가 sequence를 사용할 수 있게 합니다.

```sql
GRANT USAGE ON SEQUENCE public.training_notes_id_seq TO authenticated;
```

이 migration은 sequence 권한만 변경합니다. 제공된 최신 읽기 전용 진단에서는 sequence 권한과 `training_notes` 권한은 존재하지만 `training_note_bootstrap` 테이블은 없었습니다. API 첫 목록 요청은 해당 테이블을 먼저 조회하므로, 기존 DB에는 다음 6단계 migration을 적용하세요.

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

Stage 5의 구체적인 계약은 아직 제공되지 않았으므로 이 변경에는 포함하지 않았습니다.

`npm run bundle`의 자기 점검은 실제 로컬 HTTP 요청으로 비로그인 `/api/training-notes`가 HTTP 401로 거부되는지 확인하고 응답 상태와 비민감 요약을 기록합니다. 이는 배포 점검이나 심판 판정이 아닙니다. 로그인된 CRUD와 A/B 소유자 경계는 `node --test test/training-notes-auth.test.mjs test/supabase-auth-ui.test.mjs test/package-starter.test.mjs test/r5.test.mjs`로 로컬 테스트합니다. API의 A/B 테스트는 가상 로그인 검증기와 메모리 DB를 사용하며 실제 계정 요청은 아닙니다. 브라우저와 Production 배포의 A/B 동작은 아직 확인하지 않았습니다. 로컬에서 정적 파일을 빌드할 때는 `npm run build -- --local`을 사용합니다. 로컬 빌드는 Vercel 배포나 심판 접수를 증명하지 않으며, 서버 환경변수가 없으면 로그인 API의 DB 요청은 설정 오류를 반환합니다.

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

## 다음 단계의 코딩 도구에 전달할 규칙

[AGENTS.md](AGENTS.md)를 먼저 읽히고 한 번에 한 제작 단위만 요청하세요. 이후 단계의 로그인, 허용 경로, 5단계의 원본 API 주소, 6단계 이후 정책 규칙은 해당 단계 원고와 계약에 맞춰 추가합니다. 비밀번호·토큰·서버 전용 키·실제 학생 기록을 코드, Git, 제출 묶음에 넣지 않습니다.

`src/decider.mjs`와 `src/detect.mjs`의 로컬 시험은 반 엔진이나 운영 심판의 결과가 아닙니다. 1단계 이후 제출 묶음 계약 `aleph.defense.submission.v2`는 `scripts/bundle.mjs`에 남아 있으며, 코딩 도구가 해당 단계의 최신 배포 주소와 Git 원격을 맞춘 뒤 사용합니다.
