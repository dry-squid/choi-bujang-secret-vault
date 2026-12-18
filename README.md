# 심판 AI 판독용 요약 (현재 기준)

> 이 문서는 기능 설명과 검증 증거를 구분합니다. 아래의 **현재 판정 규칙**을 우선 확인하고, 단계별 상세 설명은 후속 절을 참고하세요. 확인하지 않은 운영 동작은 통과로 간주하지 않습니다.

## 현재 구현 범위

| 요구사항 | 구현 위치 | 현재 동작 | 확인 근거 |
|---|---|---|---|
| 등록 기기만 자료실 접근 | `src/device-registration.mjs`, `api/device/register.js`, `api/training-notes.js` | 서버가 HttpOnly 기기 쿠키의 토큰 해시와 사용자 소유의 승인 상태를 확인합니다. 미등록·pending·revoked 기기는 보호 자료 API에서 거부됩니다. | `npm.cmd run test:auth`; 실제 운영 DB·브라우저 확인은 별도 기록 필요 |
| 정상 등록 기기 허용 | `src/decider.mjs` → `decide()` | 등록 상태가 참인 유효한 정상 요청은 `allow/approved`입니다. Stage 11 중립 기준 요청도 유효한 정수 시각(0~23)을 포함해야 허용됩니다. | `npm.cmd run decider:test` |
| 미등록 기기 거부 | `src/decider.mjs` → `decide()` 첫 검사 | `deviceRegistered !== true`이면 다른 판정보다 먼저 `deny/device_not_registered`입니다. | `npm.cmd run decider:test` |
| 7단계 복합 이상 재확인 | `src/decider.mjs` → 복합 이상 조건 | 이상 시간 + 처음 보는 네트워크 + 최근 60초 내 읽기 10건 이상이 모두 맞으면 `step_up/step_up_required`입니다. | `npm.cmd run decider:test`, `npm.cmd run test:stage7` |
| 재확인 완료 처리 | `src/decider.mjs` → `stepUp.verified` 검사 | 유효한 요청에서 `stepUp.verified === true`이면 복합 이상 규칙보다 먼저 허용합니다. 미등록 기기 거부보다 우선하지 않습니다. | `npm.cmd run test:stage7` 및 판정기 테스트 |
| 설치형 웹앱 | `public/manifest.webmanifest`, `public/sw.js`, `public/index.html` | 앱 설치는 편의 기능이며 기기 신뢰의 증거가 아닙니다. 서비스 워커는 공개 앱 셸만 캐시하고 보호 API 응답은 캐시하지 않습니다. | `npm.cmd run test:stage11`; 실제 설치·브라우저 검증은 별도 확인 필요 |

## 판정 규칙: 심판 대조표

| 입력 조건 | 기대 판정 | 사유 코드 |
|---|---|---|
| `deviceRegistered`가 `true`가 아님 | `deny` | `device_not_registered` |
| 등록 기기 + 정상 요청 | `allow` | `approved` |
| 등록 기기 + Stage 11 중립 신호(`source=none`, `region/network=unknown`, `hour=0..23 정수`, 행동 사건 배열 생략) | `allow` | `approved` |
| 등록 기기 + 이상 시간 + 처음 보는 네트워크 + 최근 60초 내 읽기 10건 이상 | `step_up` | `step_up_required` |
| 유효한 요청에서 `stepUp.verified=true` | `allow` | `approved` |
| Stage 7 신뢰 신호 누락·불명확·위조 또는 잘못된 입력 | `step_up` | `step_up_required` |

판정 순서는 다음과 같습니다: (1) 미등록 기기 거부, (2) 유효한 기본 요청의 자원 구역 정책 검사, (3) Stage 6 기본 요청 허용, (4) Stage 11 중립 기준 요청 허용, (5) 나머지 요청의 형식·신호 출처 검증 및 불명확 입력 추가 확인, (6) 유효한 `stepUp.verified=true` 허용, (7) 복합 이상 조건이면 추가 확인, (8) 그 외 유효한 정상 요청 허용. 실제 실행 순서는 `src/decider.mjs`를 기준으로 합니다. 판정기 요청은 `docs/DECIDER_REQUEST.md`의 계약을 따르며 계약 밖의 `role`, `identity`, `device` 객체나 브라우저 헤더를 신뢰하지 않습니다.

## 테스트 결과와 증거 수준

- **로컬 실행 기록(사용자 제공, 2026-12-18):** `npm.cmd run decider:test` 13개 가상 사례 통과, `npm.cmd run test:stage7` 7개 테스트 통과·실패 0개.
- **CI 기록:** PR #19의 GitHub Actions 검증 성공 후 main에 병합되었습니다. 해당 CI는 빌드, 판정기 기준 테스트, 회귀 테스트, 단계 통합 테스트 및 제출 JSON 자체 검사를 수행했습니다.
- **운영 검증 미확정:** 위 결과는 코드·자동화 테스트 증거입니다. Supabase 운영 DB에서 실제 기기 승인/취소, 시크릿 브라우저 재등록, 실제 브라우저에서 승인 후 기존 메모 화면 열기까지 모두 확인했다는 뜻은 아닙니다.
- `npm.cmd run decider:test`는 가상 요청 연습이며 심판 AI의 최종 판정 증거가 아닙니다.

## 보안 경계와 알려진 제한

- 기기 토큰은 `bb_device` HttpOnly·Secure 쿠키로 전달하고 서버에는 토큰 해시를 저장합니다. JavaScript 웹 저장소에는 토큰을 보관하지 않습니다.
- 쿠키는 브라우저 프로필별 저장소에 종속됩니다. 시크릿 창을 모두 닫으면 쿠키가 삭제되므로 다음 시크릿 세션은 새 기기로 등록되어 재승인이 필요할 수 있습니다.
- User-Agent, 앱 설치 여부, standalone 실행 여부는 기기 신뢰 증거가 아닙니다. 하드웨어 기반 기기 증명은 구현하지 않았으며, 쿠키 복제 위험까지 제거하지 않습니다.
- 실제 자료 접근은 판정기 응답만으로 결정되지 않습니다. 메모 API가 로그인 사용자와 서버의 기기 승인 상태를 다시 확인합니다.

---

# BYTE BACK 방어전 시작 틀 R7

이 저장소는 학생 본인이 GitHub 저장소와 Vercel 배포를 만드는 출발점입니다. 학습용 가상 메모 네 건은 `supabase/migrations/20261207120700_move_training_notes.sql`에서 데이터베이스로 옮깁니다. 실제 학생 자료, 토큰, 비밀키를 넣지 마세요.

## 학생이 하는 일: 세 걸음

1. GitHub 계정을 만듭니다.
2. 방어전 1단계 카드의 **Deploy** 버튼을 누릅니다. Vercel에 GitHub로 로그인하고, 새 저장소가 **본인 계정의 Public 저장소**인지 확인한 뒤 Deploy를 누릅니다.
3. 배포가 끝나면 화면에 나온 `https://…vercel.app` 주소를 방어전 1단계 카드에 붙여넣고 제출합니다. 저장소 주소나 설정 파일은 적지 않습니다.

`/` 자료실은 Supabase 이메일·비밀번호 로그인·로그아웃과 사용자별 메모 작성·조회·수정·삭제 화면을 제공합니다. 브라우저에는 Supabase SDK, 공개 키, access token, refresh token이 없습니다. 로그인·세션 확인·갱신·로그아웃은 /api/auth/* 서버 함수가 처리하고, 토큰은 AES-256-GCM으로 암호화한 HttpOnly; Secure; SameSite=Lax 쿠키에 저장됩니다. JavaScript는 쿠키를 읽을 수 없으며 메모 API가 쿠키의 토큰을 src/verify-login.mjs로 검증합니다. 첫 인증 조회에서 허용된 네 개의 가상 시작 메모를 사용자 소유 복사본으로 초기화하며, 삭제한 메모는 다시 나타나지 않습니다. 메모 소유자는 검증된 토큰의 사용자 ID로만 정하고, 모든 조회·수정·삭제 쿼리를 그 소유자 ID로 제한합니다. 비로그인·잘못된 토큰은 메모 없이 거부하며, 브라우저가 보낸 `userId`, `role`, `owner_id`는 신뢰하지 않습니다. 목록·단건 조회와 수정 응답은 `{id,title,body}`, POST 응답은 `{id}`이며 PUT 본문은 `{title,body}`입니다. 다른 사용자 메모는 단건 조회·수정·삭제에서 404로 응답하고, owner_id를 포함한 추가·수정 요청은 거부합니다. `/data.json`에는 정적 JSON 파일이 남아 있더라도 빈 `notes` 목록만 포함합니다. 1단계 접수와 심판 판정은 포털에서 확인합니다.

## 시작 틀의 자동 처리

`vercel.json`은 정적 결과물 `public`을 배포합니다. 빌드 명령 `npm run build`는 Vercel이 제공하는 GitHub 저장소 소유자·이름, 커밋 SHA, 배포 URL을 검증하고 `public/aleph.json`을 생성합니다. 이 값이 없으면 빌드가 실패하므로, 성공한 것처럼 빈 주소를 내보내지 않습니다. `aleph.json`의 내용만으로 저장소 소유권이나 방어 성공을 인정하지 않습니다. 심판이 공개 저장소의 실제 커밋과 배포된 자료를 따로 대조해야 합니다.

`aleph.config.json`의 `repoUrl`은 `https://github.com/dry-squid/choi-bujang-secret-vault`, `publicAppUrl`은 `https://choi-bujang-secret-vault-h621pemj0-dry-squid.vercel.app`으로 설정되어 있습니다. `identityProvider.issuer`는 `https://ameazrqagbqeahbxeaou.supabase.co/auth/v1`이며, 원본 API는 `https://ameazrqagbqeahbxeaou.supabase.co/rest/v1/training_notes`입니다. 단계 값은 11입니다. `allowedRoutes`에는 메모 CRUD, 인증, 기기 등록 경로가 들어 있습니다. 실제 최신 배포와 설정 연결은 이 작업에서 확인하지 않았습니다. 빌드는 2~12단계 설정을 확인하고 `public/aleph.json`을 생성하지만, `/data.json`을 생성하거나 학습 메모를 정적 파일에 복사하지 않습니다. Vercel의 `/api/training-notes/:id` rewrite는 동일한 함수에 메모 ID를 전달합니다.

`api/training-notes.js`는 서버 환경변수 `SUPABASE_URL`과 `SUPABASE_SECRET_KEY`로 `public.training_notes`를 읽고 씁니다. 서버 함수는 먼저 `src/verify-login.mjs`로 학생의 Supabase 접근 토큰을 검증한 뒤, 서버 전용 키 클라이언트로 DB에 접근합니다. 이 클라이언트는 RLS를 우회하므로 사용자 소유 메모의 모든 읽기·수정·삭제는 반드시 검증된 사용자 ID 조건으로 제한합니다. 브라우저 JWT는 DB 요청 Authorization 헤더로 전달하지 않습니다. Vercel 서버 환경변수 `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_PUBLISHABLE_KEY`, `AUTH_COOKIE_SECRET` 설정 방법과 migration·운영 확인 절차는 위의 시작 틀 문서 및 5단계 내용을 따릅니다. 실제 DB에 접속하거나 migration을 실행하지 않았습니다.

## 가상 판정기와 재실행 방법

`src/decider.mjs`는 `docs/DECIDER_REQUEST.md` 계약의 18개 요청 키와 `signals`, `stepUp`, `recentEvents`의 허용 필드만 검사합니다. `role`, `identity`, `device`나 계약 밖 클라이언트 헤더는 신뢰 입력으로 취급하지 않습니다. 신호 출처가 `judge_fixture`인 로컬 가상 사건에만 시각·네트워크·행동 규칙을 적용합니다. 다른 출처, unknown, 누락·불명확한 신호는 정상값으로 보충하지 않고 `step_up`으로 보냅니다. 평소와 다른 시간·처음 보는 네트워크·최근 60초 안에 자료 10건 이상 읽기가 결합된 가상 사건은 `step_up/step_up_required`; 정상·지역만 다른 가상 사건은 `allow/approved`; 미등록 기기는 기존 규칙대로 `deny/device_not_registered`입니다. `RULE_IDS`는 `device_registered`, `step_up_required`, `resource_zone_policy`입니다.

새 checkout에서 `npm install` 후 실행하는 명령:

```powershell
npm.cmd run decider:test
npm.cmd run fixture:7
npm.cmd run test:stage7
```

기대 결과는 등록 정상 요청 `allow`, 복합 가상 사건 `step_up`, 지역만 다른 요청 `allow`, 미등록 기기 `deny`입니다. 계약 밖의 위조 헤더가 포함된 요청은 신호로 승격되지 않으며 형식 오류로 `step_up`입니다. `npm run decider:test`, `npm run fixture:7`은 가상 요청 연습이지 운영 심판 판정이나 실제 자료 차단 검증이 아닙니다. 위 명령과 `npm install`은 이 작업에서 실행하지 않았습니다.

## 6단계 저장점: 관리자 승인 기기 등록

브라우저는 서버가 발급한 무작위 토큰을 `bb_device` HttpOnly·Secure 쿠키로 보관하고, 서버는 토큰 원문이 아닌 SHA-256 해시만 `public.device_registrations`에 저장합니다. 신규 기기는 `pending`으로 등록되며, 관리자가 Supabase SQL Editor에서 승인해야 자료실 API가 허용됩니다. 브라우저가 전송하는 `deviceRegistered` 값은 사용하지 않습니다. migration `supabase/migrations/20261215090000_device_registrations.sql`은 저장소에만 있으며 운영 DB에는 실행하지 않았습니다. `device_label`은 User-Agent 참고 문자열일 뿐 신뢰할 수 있는 기기 증명이 아닙니다. 하드웨어 기반 증명은 구현하지 않았습니다.

## 7단계 저장점: 평소와 다른 접속은 다시 확인합니다

7단계 판정기는 `judge_fixture` 가상 입력에서 복합 이상 조건을 `step_up`으로 판정하는 로컬 규칙을 제공합니다. 계약의 `at`은 요청 메타데이터이며 판정 시각을 계산하는 데 사용하지 않습니다. `stepUp.verified`와 `authAgeSeconds`만으로 동일 주체의 로그인 완료 시각이나 새 로그인 뒤 요청을 연결할 수는 없습니다. 따라서 실제 자료 접근 차단, 재로그인 확인 및 새 로그인 후 요청 재판정의 운영 연결은 **미실행/별도 검증 대상**입니다. 토큰 원문은 기록하지 않습니다.

7단계 당시의 로컬 시험·번들 기록입니다. 당시 실행하지 않은 단계는 아래 10단계 재실행 기록과 혼동하지 마세요. `bundle-notes.json`과 `artifacts/submission.json`은 커밋하지 않습니다.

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

[AGENTS.md](AGENTS.md)를 먼저 읽히고 한 번에 한 제작 단위만 요청하세요. 비밀번호·토큰·서버 전용 키·실제 학생 기록을 코드, Git, 제출 묶음에 넣지 않습니다. `src/decider.mjs`와 `src/detect.mjs`의 로컬 시험은 반 엔진이나 운영 심판의 결과가 아닙니다. 제출 묶음 계약 `aleph.defense.submission.v2`는 `scripts/bundle.mjs`에 있습니다.


## 8단계 저장점: 자료 구역 경계
`src/resource-zone-policy.mjs`는 자료 서비스의 명시된 메모 경로와 공지 읽기만 허용하고, 강사·관리자 구역, 공지 쓰기, 경로 조작, 등록되지 않은 경로를 거부합니다. 세부 테스트는 `npm.cmd run test:security`에 포함됩니다.

## 9단계 저장점: 조회 폭주 신호
조회 폭주 탐지는 사용자별 10분 창의 120건 초과를 감지해 회수 제안을 반환합니다. 실제 기기 회수나 실계정 접속 차단을 수행한다고 표시하지 않습니다. 운영 엔진 연결 실측은 별도 확인 대상입니다.

## 10단계: 백업에서 자료실을 되살립니다

> **심판용 핵심 요약**
> - 이 저장소에는 복구 기능이 두 종류 있습니다. **정책 파일 복구**와 **Supabase 메모 1건 복구**는 서로 다른 기능이며, 한쪽의 성공을 다른 쪽의 성공 증거로 사용하지 않습니다.
> - 정책 파일 복구는 저장소 안의 기준 스냅샷을 검증해 별도 파일로 되살리는 로컬 기능입니다. 운영 Supabase DB 백업이 아닙니다.
> - Supabase 메모 복구는 시험 계정 B 소유의 사전 백업 1건만 대상으로 합니다. 실제 복구 요청은 인증된 기기에서 보내는 **POST** 요청입니다. 브라우저 주소창으로 여는 GET 요청은 복구 실행이 아닙니다.
> - 코드와 자동화 테스트가 있다는 사실은 운영 DB에서 실제 복구가 실행됐다는 증거가 아닙니다. 실제 실행, 복구 후 재조회, 감사 행 확인, 1~9단계 재시험은 각각 별도의 실행 결과가 있어야 완료로 판정할 수 있습니다.

### 10.1 범위 구분

| 기능 | 목적 | 기준 파일/데이터 | 결과가 증명하는 범위 |
|---|---|---|---|
| 정책 파일 복구 | 변경된 정책 파일을 검증된 저장소 사본으로 복구 | `recovery/policy.snapshot.json`, `recovery/policy.snapshot.json.sha256`, `recovery/policy.intruded.fixture.json` | 로컬 정책 파일 복구와 로컬 감사 기록 |
| Supabase 메모 복구 | 시험 계정 B 소유의 메모 한 건을 백업 내용으로 복구 | `training_note_recovery_backups` 테이블의 한 행 | 해당 메모의 DB 복구 및 트랜잭션 감사 행 |

**중요:** `recovery/policy.snapshot.json`은 Stage 9 기준 정책 파일입니다. `liveDatabaseExport: false`이므로 운영 Supabase에서 추출한 DB 백업이 아닙니다. 실제 DB 정책과 스냅샷의 일치 여부는 `docs/STAGE10_POLICY_CHECK.sql`의 읽기 전용 조회 결과로 따로 확인해야 합니다. 이 SQL은 메모 복구 기록이나 감사 행의 존재를 검사하지 않습니다.

### 10.2 정책 파일 복구

**관련 구현**
- 스냅샷 해시 검증·차이 계산·별도 파일 복구: `src/recovery.mjs`
- 실행 전 입력 재검증·버전 비교·변경 범위 표시: `scripts/recovery-tool.mjs`
- 기준 사본: `recovery/policy.snapshot.json`
- 기준 사본 해시: `recovery/policy.snapshot.json.sha256`
- 변조 시험본: `recovery/policy.intruded.fixture.json`
- 자동화 테스트: `test/recovery.test.mjs`

복구는 아래 순서를 지킵니다. **미리보기에서 확인한 뒤 별도 실행 명령을 시작하더라도, 복구 명령은 그 시점의 입력 파일을 다시 읽고 검증합니다.** 미리보기 결과를 이전 실행의 결과라고 가정하거나, 과거에 확인한 해시·버전을 현재 입력에 그대로 적용하지 않습니다.

1. **복구 직전 입력 재읽기:** 실행할 때마다 스냅샷, 해시 파일, 현재 시험 정책 사본을 디스크에서 다시 읽습니다.
2. **사본 존재 및 형식 확인:** 세 입력 파일 중 하나라도 없거나 읽을 수 없으면 즉시 중단합니다. JSON을 해석할 수 없거나 필수 구조가 잘못되어도 중단합니다.
3. **무결성 검증:** 스냅샷 파일의 SHA-256을 다시 계산해 `policy.snapshot.json.sha256` 값과 비교합니다. 일치하지 않으면 중단합니다.
4. **버전 검증:** 현재 시험 정책 사본의 `schema`, `policyVersion`, `stage`가 검증된 스냅샷의 값과 모두 같은지 비교합니다. 하나라도 다르면 중단합니다.
5. **변경 범위 표시:** 검증을 모두 통과한 뒤 현재 시험 정책과 복구 기준 사본의 차이만 계산해 필드별 현재값·복구값과 변경 건수를 출력합니다. 이 저장소의 침공 fixture에서 예상하는 변경은 `decider.ruleSemantics.device_registered` 한 항목입니다.
6. **복구 실행:** 위 검증과 변경 범위 확인이 끝난 경우에만 `--write-copy` 옵션에 따라 별도 `.restored.json` 파일을 생성하고 감사 JSONL에 기록을 추가합니다. 원본 스냅샷, 해시 파일, 시험 정책 사본은 덮어쓰지 않습니다.

**사본 누락, 파일 읽기 실패, JSON 형식 오류, SHA-256 불일치, 버전 불일치가 발생하면 복구 파일과 감사 기록을 쓰기 전에 중단합니다.** 검증 실패를 무시하고 진행하거나, 다른 버전의 사본으로 자동 대체하지 않습니다. 이 중단은 검증 단계에서 새 복구 결과를 만들지 않는다는 의미이며, 기존 파일을 정리하거나 수정하는 동작은 하지 않습니다.

프로젝트 루트 PowerShell에서 미리보기 명령을 실행합니다.

```powershell
npm.cmd run recovery:check -- --snapshot recovery/policy.snapshot.json --candidate recovery/policy.intruded.fixture.json
```

미리보기 출력에서 기준 버전 `stage9-baseline`, Stage 9, 사본 SHA-256, 변경 건수, 변경 경로와 이전값·복구값을 확인합니다. 예상 변경 경로와 건수가 다르거나 오류가 나오면 복구 명령을 실행하지 말고 입력 사본을 먼저 조사합니다.

변경 범위가 예상과 일치할 때 복구 명령을 실행합니다.

```powershell
npm.cmd run recovery:check -- --snapshot recovery/policy.snapshot.json --candidate recovery/policy.intruded.fixture.json --write-copy --output recovery/policy.restored.json --audit recovery/policy-restore.audit.jsonl
```

**복구 명령도 입력 파일을 새로 읽고 SHA-256·버전·변경 범위를 다시 확인한 다음 쓰기를 시작합니다.** 따라서 미리보기 후 사본이나 해시 파일이 바뀌었거나 사라졌다면, 새 복구 실행은 검증 단계에서 중단됩니다. 출력 파일이 이미 존재하면 덮어쓰지 않고 중단합니다.

복구 결과는 별도 정책 파일과 로컬 감사 JSONL에만 기록됩니다. 실제 `src/decider.mjs`, `aleph.config.json`, Supabase 운영 DB·권한은 변경하지 않습니다. 이 절차의 성공은 **검증된 저장소 정책 사본의 로컬 복구 성공**만 증명하며, 운영 DB 복원이나 실제 접근 정책 재시험을 증명하지 않습니다.

### 10.3 Supabase 메모 백업 준비

**관련 파일**
- 테이블·함수·권한 migration: `supabase/migrations/20261218130000_stage10_note_recovery.sql`
- 시험 계정 B의 백업 1건 생성 SQL: `docs/STAGE10_BACKUP_B.sql`
- 백업 해시 계산 및 검증: `src/note-recovery.mjs`
- 백업·복구 API: `api/training-notes-restore.js`
- DB 복구와 감사 기록 트랜잭션: `restore_training_note_from_backup(...)` in `supabase/migrations/20261218130000_stage10_note_recovery.sql`
- 자동화 테스트: `test/note-recovery.test.mjs`

운영 DB를 대상으로 하는 순서는 다음과 같습니다.

1. Supabase Dashboard의 SQL Editor에서 `supabase/migrations/20261218130000_stage10_note_recovery.sql` 전체를 실행합니다. 이 migration은 비공개 백업 테이블 `training_note_recovery_backups`, 감사 테이블 `training_note_recovery_audit`, 복구 함수 `restore_training_note_from_backup`을 만듭니다. 브라우저 역할에는 이 테이블과 함수의 권한을 주지 않으며, 감사 테이블에는 UPDATE·DELETE 권한을 부여하지 않습니다.
2. 시험 계정 B로 자료실에 로그인합니다. 기기는 관리자 승인 상태여야 합니다. 이 단계는 계정·기기 준비이며 백업 생성 자체는 아닙니다.
3. `docs/STAGE10_BACKUP_B.sql`에서 `REPLACE_WITH_TEST_ACCOUNT_B_EMAIL`만 시험 계정 B의 이메일로 바꾸고 실행합니다. 이 SQL은 B 소유의 가상 시작 메모 중 하나를 선택해 백업합니다. 우선순위는 과제, 포트폴리오, 아침 리추얼, 훈련 행정 자료입니다.
4. SQL 결과가 정확히 대상 메모를 반환하는지 확인합니다. 최소한 `backup_id`, `source_note_public_id`, `owner_id`, `content_sha256`를 기록합니다. 결과가 0행이면 백업이 만들어졌다고 판정하지 않습니다.
5. 백업 결과를 확보한 뒤에만 시험 대상 메모를 의도적으로 수정하거나 삭제합니다. 백업 전에 수정·삭제하면 원본 백업 증거가 되지 않습니다.

백업 테이블의 해시는 다음 문자열을 UTF-8로 연결한 값의 SHA-256입니다.

```text
source_note_public_id + newline
owner_id + newline
title + newline
content
```

Node 구현 `trainingNoteBackupSha256()`과 PostgreSQL migration의 해시 계산식은 같은 순서와 구분자를 사용합니다. API는 메모 UUID와 소유자 UUID가 요청한 사용자와 일치하는지 확인하고, 저장된 해시를 다시 계산합니다. 해시가 없거나 일치하지 않으면 복구 트랜잭션을 호출하지 않습니다.

### 10.4 실제 메모 복구 요청

**정확한 공개 경로**

```http
POST /api/training-notes/{B의 source_note_public_id}/restore
```

Vercel rewrite는 위 경로를 `api/training-notes-restore.js`에 전달합니다. `aleph.config.json`의 `restoreRoute`, `allowedRoutes` 및 `src/resource-zone-policy.mjs`에도 동일한 POST 경로가 등록되어 있습니다.

**GET이 아닙니다.** 주소를 시크릿 창의 주소창에 붙여 넣으면 GET 요청이 전송되며, API는 `405 METHOD_NOT_ALLOWED`와 `Allow: POST`를 반환합니다. 이는 복구 실패가 아니라 허용되지 않은 HTTP 메서드입니다. 복구는 로그인 세션, 같은 출처 요청, 승인된 기기 쿠키가 있는 사용자 세션에서 POST로 실행해야 합니다.

복구 API는 다음 검사를 순서대로 수행합니다.

1. 요청 메서드가 POST인지, 출처가 허용됐는지, 본문이 없거나 빈 객체인지 확인합니다. 메모 내용을 요청 본문으로 덮어쓰는 방식은 허용하지 않습니다.
2. 요청 메모 ID가 UUID인지 확인합니다.
3. Supabase 로그인 토큰으로 학생 사용자 ID를 검증합니다.
4. 현재 기기의 `bb_device` 토큰 해시가 해당 사용자 소유의 승인 기기인지 확인합니다.
5. `training_note_recovery_backups`에서 요청 메모 ID와 검증된 사용자 ID가 모두 일치하는 백업 한 건을 읽습니다.
6. 백업 ID·메모 ID·소유자 ID·제목·내용으로 SHA-256을 다시 계산하고 저장된 해시와 비교합니다.
7. 검증된 백업 ID, 메모 ID, 소유자 ID, 해시를 DB 함수에 전달합니다. DB 함수는 같은 트랜잭션 안에서 해당 메모 한 건을 갱신하거나 재생성하고, `training_note_recovery_audit`에 감사 행을 추가합니다.
8. 반환된 메모 ID·소유자 ID·해시·감사 이벤트 ID가 요청 및 검증 결과와 일치하는지 확인한 뒤 성공 응답을 보냅니다.

**성공 응답의 구조**

```json
{
  "id": "<복구한 메모 UUID>",
  "restored": true,
  "mode": "updated",
  "contentSha256": "<64자리 SHA-256>",
  "auditEventId": "<감사 이벤트 UUID>"
}
```

`mode`는 기존 메모를 갱신하면 `updated`, 삭제된 메모를 다시 만들면 `inserted`입니다. 실제 UUID와 SHA-256은 실행 때 DB가 반환한 값이어야 하며 문서에 임의의 값으로 채우지 않습니다.

대표 오류 응답은 다음과 같습니다.

| HTTP | 오류 코드 | 의미 |
|---:|---|---|
| 400 | `INVALID_NOTE_ID` 또는 `RESTORE_BODY_NOT_ALLOWED` | 메모 ID 형식 또는 요청 본문 오류 |
| 401 | `AUTHENTICATION_REQUIRED`, `INVALID_AUTHORIZATION` 등 | 로그인·사용자 검증 실패 |
| 403 | `ORIGIN_NOT_ALLOWED`, `DEVICE_NOT_APPROVED` 등 | 출처 또는 기기 승인 실패 |
| 404 | `RECOVERY_BACKUP_NOT_FOUND` | 해당 사용자 소유의 백업을 찾지 못함 |
| 405 | `METHOD_NOT_ALLOWED` | GET 등 POST 이외의 요청 |
| 409 | `RECOVERY_BACKUP_INTEGRITY_FAILED` | 백업 해시 불일치 |
| 502/503 | `RECOVERY_UNAVAILABLE` 등 | DB·인증 제공자·설정 문제 |

### 10.5 복구 후 반드시 별도로 확인할 증거

복구 API의 HTTP 200 응답은 트랜잭션 함수가 복구 결과와 감사 이벤트 ID를 반환했다는 증거입니다. **그 응답만으로 브라우저에서 복구된 제목·내용을 다시 읽어 비교했다거나, 1~9단계 재시험을 완료했다고 주장하지 않습니다.** 현재 복구 API 코드에는 복구 후 메모를 별도 GET으로 다시 읽는 단계가 없습니다. 아래 확인을 별도로 수행하고 실제 결과를 기록해야 합니다.

| 순서 | 확인할 항목 | 통과 증거 |
|---:|---|---|
| 1 | 사전 백업 | B 계정 소유의 백업 행 1건과 메모 ID·소유자 ID·SHA-256 |
| 2 | 변조/삭제 | 백업 이후 대상 메모가 의도한 시험 상태로 변경 또는 삭제된 기록 |
| 3 | 복구 실행 | 인증된 B 세션의 POST 응답 200, `restored: true`, 메모 ID, SHA-256, 감사 이벤트 ID |
| 4 | 복구 자료 재조회 | 일반 메모 조회 또는 자료실 새로고침 후 동일 메모 ID·B 소유자·백업 당시 제목과 내용 확인 |
| 5 | 감사 기록 | `training_note_recovery_audit`의 새 행에서 같은 메모 ID·소유자 ID·감사 이벤트 ID·복구 후 해시 확인 |
| 6 | 소유권 격리 | B가 A의 메모를 조회·복구하려 할 때 차단되고 A의 메모가 변경되지 않음 |
| 7 | 기존 규칙 재시험 | 1~9단계의 정상 요청은 허용되고 금지 요청은 기존 기대값대로 차단되는지 다시 확인 |

감사 행 조회 예시(실제 UUID로 바꿔 실행):

```sql
SELECT
  audit_event_id,
  backup_id,
  source_note_public_id,
  owner_id,
  actor_user_id,
  action,
  before_content_sha256,
  after_content_sha256,
  occurred_at
FROM public.training_note_recovery_audit
WHERE source_note_public_id = '<B의 메모 UUID>'
  AND owner_id = '<B의 사용자 UUID>'
ORDER BY occurred_at DESC;
```

조회 결과의 `audit_event_id`는 POST 성공 응답의 `auditEventId`와 같아야 합니다. `after_content_sha256`는 백업 행의 `content_sha256` 및 성공 응답의 `contentSha256`와 같아야 합니다. 기존 감사 행이 삭제되거나 덮어써지지 않았는지도 확인합니다. 이 조회 결과가 없으면 감사 기록을 확인했다고 기록하지 않습니다.

### 10.6 자동화 테스트와 실제 운영 검증의 차이

프로젝트 루트 PowerShell에서 실행합니다.

```powershell
npm.cmd run test:stage10
npm.cmd run test:auth
npm.cmd run test:security
```

- `test/recovery.test.mjs`: 정책 스냅샷 해시, 침공 fixture의 단일 변경, 별도 복구 파일, 기존 감사 JSONL 보존 및 출력 덮어쓰기 방지를 테스트합니다.
- `test/note-recovery.test.mjs`: **mock DB**를 사용해 복구 API의 인증·기기·소유자 검사, 해시 변조 거부, DB 복구 RPC 호출 및 응답 형식을 테스트합니다. 실제 Supabase 데이터베이스에 접속하지 않습니다.
- `test/resource-zone-policy.test.mjs`: 복구 경로가 notes 서비스의 UUID 대상 POST만 허용하고 잘못된 메서드·서비스·ID를 거부하는지 테스트합니다.
- `test:auth`: 기존 인증·세션·기기 등록 회귀 테스트입니다.
- `test:security`: 기존 판정기·자료 구역·복구·작전실·XDR 테스트를 함께 실행합니다.

이 명령이 모두 통과하면 **저장소 자동화 테스트 통과**로만 기록합니다. Supabase migration 적용, B 계정 백업 생성, 실제 메모 복구, 복구 후 재조회, 운영 감사 행, 실제 1~9단계 재시험은 별도 운영 증거가 있어야 통과입니다.

### 10.7 심판 제출 시 증거 정리

심판 AI가 기능 설명과 실제 수행 증거를 혼동하지 않도록 제출 설명은 아래 구조로 작성합니다.

1. **구현 위치:** 위 표의 파일 경로를 그대로 기재합니다.
2. **실행 환경:** Vercel 배포 커밋, Supabase migration 적용 여부, 시험 계정(실제 이메일 대신 A/B 표기)을 구분합니다.
3. **백업 결과:** 백업 ID, 메모 UUID, 소유자 UUID, SHA-256을 기록합니다. 토큰·쿠키·비밀키·실제 메모 본문은 제출하지 않습니다.
4. **복구 결과:** 요청 방식 POST, HTTP 상태, 응답의 `restored`, `mode`, `contentSha256`, `auditEventId`를 기록합니다.
5. **독립 확인:** 복구 후 GET 재조회 결과와 감사 테이블의 대응 행을 각각 제시합니다.
6. **재시험:** 1~9단계 각각의 정상/금지 시나리오에 대해 기대 결과와 실제 결과를 나란히 기록합니다.
7. 확인하지 않은 항목은 PASS라고 쓰지 말고 `미실행` 또는 `확인 불가`라고 표시합니다.

`npm.cmd run bundle`이 만드는 `artifacts/submission.json`은 저장소 self-check와 제출 메타데이터입니다. 이 파일만으로 실제 Supabase 복구·재조회·감사 행·운영 재시험이 수행됐다고 증명하지 않습니다. 로컬 감사 파일, 복구 출력 파일, 인증 토큰, 쿠키, 비밀키 및 실제 메모 본문은 Git에 커밋하지 않습니다.

## 11단계 저장점: 나만의 접속 앱을 완성합니다

### 설치형 웹앱
- `public/manifest.webmanifest`가 앱 이름, 시작 경로, standalone 표시 방식, 테마 색상 및 앱 아이콘을 정의합니다.
- `public/sw.js`는 공개 앱 셸·아이콘·오프라인 안내만 캐시합니다. 인증·기기 등록·메모 API 응답은 캐시하지 않습니다.
- `public/offline.html`은 오프라인에서 보호 자료를 열 수 없다는 안내만 제공합니다. 메모·인증 데이터는 오프라인 저장소에 복사하지 않습니다.
- 설치 버튼은 브라우저가 `beforeinstallprompt`를 제공할 때만 표시됩니다. 지원하지 않는 브라우저는 브라우저 메뉴의 앱 설치 또는 홈 화면 추가를 사용합니다.
- 설치 여부, standalone 실행 여부, User-Agent는 기기 신뢰 증거가 아닙니다.

### 서버 승인과 기존 자료실 화면
- 로그인 후 `POST /api/device/register`가 서버에서 로그인 사용자를 검증하고 기기 토큰 해시를 조회합니다. 신규 기기는 `pending`으로 등록되며, 관리자가 승인해야 합니다.
- 기기 토큰 원문은 `bb_device`의 HttpOnly·Secure·SameSite=Lax 쿠키로만 전달합니다. JavaScript가 읽는 웹 저장소에는 토큰이나 개인키를 저장하지 않습니다. 이 방식은 하드웨어 기반 기기 증명이 아니며 쿠키 복제 위험까지 제거하지 않습니다.
- 화면은 승인 응답이 서버에서 확인되기 전까지 메모 목록과 편집기를 숨깁니다. 승인 버튼이나 화면 상태만으로 권한을 부여하지 않습니다.
- 서버가 `status: "approved"`를 반환하면 기존 메모 편집 화면을 열고 `GET /api/training-notes`로 자료를 불러옵니다. 메모 목록 조회에 일시적인 오류가 발생해도 서버 승인이 이미 확인된 경우 편집 화면을 닫아 버리지 않고 오류 상태와 재시도 경로를 표시합니다. 재시도도 `POST /api/device/register`의 서버 승인 확인을 다시 통과해야 합니다.
- 각 메모 API 요청은 다시 로그인 사용자, 기기 토큰 해시의 소유권, DB의 `approved` 상태를 확인합니다. 승인 취소·미등록·pending 기기는 자료 API에서 거부됩니다. UI 표시는 서버 검사를 대체하지 않습니다.
- 오프라인, 승인 확인 실패, 미등록, pending, revoked 상태에서는 보호 자료를 표시하지 않습니다.

### 판정기 우선순위와 7단계 보존
- 미등록 기기는 모든 다른 조건보다 먼저 `deny/device_not_registered`로 거부합니다.
- 등록 기기의 Stage 11 중립 기준 요청은 서버가 제공한 `signals.source: "none"`, `region/network: "unknown"`이고 행동 사건 묶음이 제공되지 않으며, `signals.hour`가 0~23 사이의 정수인 경우에만 `allow/approved`입니다. 시각 신호가 없거나 범위를 벗어나면 중립 기준 요청으로 인정하지 않습니다. 이는 위치·네트워크를 정상이라고 추정하는 것이 아니라, 해당 요청에 행동 신호가 없음을 나타내는 중립 기준 경로입니다.
- 7단계의 `judge_fixture` 입력은 기존처럼 엄격히 검사합니다. 복합 이상(이상 시간 + 처음 보는 네트워크 + 최근 고용량 읽기)은 `step_up`; 지역만 다른 정상 사건은 `allow`; 누락·불명확·위조 헤더 신호는 `step_up`입니다.
- `stepUp.verified === true`인 유효한 재확인 결과는 이상 행동 규칙보다 먼저 허용합니다. 미등록 기기 거부 우선순위는 유지합니다.
- `src/decider.mjs`는 `docs/DECIDER_REQUEST.md`의 계약 필드만 읽으며 `role`, `identity`, `device` 객체를 신뢰 입력으로 사용하지 않습니다. 응답의 모든 `ruleIds`는 `RULE_IDS`에 등록된 이름이어야 합니다.

### 확인 명령
```powershell
npm.cmd run decider:test
npm.cmd run test:stage7
npm.cmd run test:stage11
npm.cmd run test:auth
npm.cmd run test:security
```

`decider:test`에는 등록 기기의 Stage 11 중립 기준 요청이 `allow`, 미등록 기기가 `deny`, Stage 7 복합 이상 요청이 `step_up`인지 확인하는 가상 사례가 포함됩니다. Stage 11 중립 기준 경로는 `signals.hour`가 0~23 사이의 정수인지도 검사합니다. 최근 행동 사건 배열이 생략된 중립 요청만 이 경로로 허용하며, 잘못된 시각은 중립 요청으로 허용하지 않습니다. Stage 7의 `judge_fixture` 신호 누락·불명확·위조 사례는 계속 `step_up`이어야 합니다.

#### 2026-12-18 로컬 재실행 결과

사용자가 프로젝트 루트 PowerShell에서 아래 두 명령을 실행해 확인했습니다.

```powershell
npm.cmd run decider:test
npm.cmd run test:stage7
```

- `decider:test`: 13개 가상 판정 사례 모두 `통과`로 출력됐습니다. 등록 기기의 Stage 11 중립 신호 요청은 `allow/approved`, 미등록 기기는 `deny/device_not_registered`, 복합 이상 접속은 `step_up/step_up_required`였습니다. 행동·지역·네트워크·시각·접속 신호 누락, 출처 불명확, 위조 클라이언트 헤더 사례도 기대한 `step_up` 결과였습니다.
- `test:stage7`: Node 테스트 7개 통과, 실패 0개였습니다. 일반 fixture 허용과 복합 이상 재확인, 지역 단독 차이, 미등록 기기 규칙, 누락·불명확·위조 신호, 입력에서의 역할·신원·기기 속성 무시, 응답 형식 및 fixture 검증이 통과했습니다.

이 결과는 사용자가 실행한 로컬 가상 요청 및 자동화 테스트의 통과 기록입니다. `decider:test` 출력 자체가 명시하듯 심판 통과 증거는 아니며, 실제 브라우저·운영 DB에서 승인된 기기로 자료실이 열리는지에 대한 운영 증거를 대신하지 않습니다. 실제 배포에서는 승인 전 화면 차단, 관리자 승인 후 기존 화면 표시, 메모 목록 조회를 별도로 확인합니다.
