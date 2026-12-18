# BYTE BACK 방어전 시작 틀 R7

이 저장소는 학생 본인이 GitHub 저장소와 Vercel 배포를 만드는 출발점입니다. 학습용 가상 메모 네 건은 `supabase/migrations/20261207120700_move_training_notes.sql`에서 데이터베이스로 옮깁니다. 실제 학생 자료, 토큰, 비밀키를 넣지 마세요.

## 학생이 하는 일: 세 걸음

1. GitHub 계정을 만듭니다.
2. 방어전 1단계 카드의 **Deploy** 버튼을 누릅니다. Vercel에 GitHub로 로그인하고, 새 저장소가 **본인 계정의 Public 저장소**인지 확인한 뒤 Deploy를 누릅니다.
3. 배포가 끝나면 화면에 나온 `https://…vercel.app` 주소를 방어전 1단계 카드에 붙여넣고 제출합니다. 저장소 주소나 설정 파일은 적지 않습니다.

`/` 자료실은 Supabase 이메일·비밀번호 로그인·로그아웃과 사용자별 메모 작성·조회·수정·삭제 화면을 제공합니다. 브라우저에는 Supabase SDK, 공개 키, access token, refresh token이 없습니다. 로그인·세션 확인·갱신·로그아웃은 /api/auth/* 서버 함수가 처리하고, 토큰은 AES-256-GCM으로 암호화한 HttpOnly; Secure; SameSite=Lax 쿠키에 저장됩니다. JavaScript는 쿠키를 읽을 수 없으며 메모 API가 쿠키의 토큰을 src/verify-login.mjs로 검증합니다. 첫 인증 조회에서 허용된 네 개의 가상 시작 메모를 사용자 소유 복사본으로 초기화하며, 삭제한 메모는 다시 나타나지 않습니다. 메모 소유자는 검증된 토큰의 사용자 ID로만 정하고, 모든 조회·수정·삭제 쿼리를 그 소유자 ID로 제한합니다. 비로그인·잘못된 토큰은 메모 없이 거부하며, 브라우저가 보낸 `userId`, `role`, `owner_id`는 신뢰하지 않습니다. 목록·단건 조회와 수정 응답은 `{id,title,body}`, POST 응답은 `{id}`이며 PUT 본문은 `{title,body}`입니다. 다른 사용자 메모는 단건 조회·수정·삭제에서 404로 응답하고, owner_id를 포함한 추가·수정 요청은 거부합니다. `/data.json`에는 정적 JSON 파일이 남아 있더라도 빈 `notes` 목록만 포함합니다. 1단계 접수와 심판 판정은 포털에서 확인합니다.

## 시작 틀의 자동 처리

`vercel.json`은 정적 결과물 `public`을 배포합니다. 빌드 명령 `npm run build`는 Vercel이 제공하는 GitHub 저장소 소유자·이름, 커밋 SHA, 배포 URL을 검증하고 `public/aleph.json`을 생성합니다. 이 값이 없으면 빌드가 실패하므로, 성공한 것처럼 빈 주소를 내보내지 않습니다. `aleph.json`의 내용만으로 저장소 소유권이나 방어 성공을 인정하지 않습니다. 심판이 공개 저장소의 실제 커밋과 배포된 자료를 따로 대조해야 합니다.

`aleph.config.json`의 `repoUrl`은 `https://github.com/dry-squid/choi-bujang-secret-vault`, `publicAppUrl`은 `https://choi-bujang-secret-vault-h621pemj0-dry-squid.vercel.app`으로 설정되어 있습니다. `identityProvider.issuer`는 `https://ameazrqagbqeahbxeaou.supabase.co/auth/v1`이며, 원본 API는 `https://ameazrqagbqeahbxeaou.supabase.co/rest/v1/training_notes`입니다. 단계 값은 10입니다. `allowedRoutes`에는 메모 CRUD, 인증, 기기 등록 경로가 들어 있습니다. 실제 최신 배포와 설정 연결은 이 작업에서 확인하지 않았습니다. 빌드는 2~12단계 설정을 확인하고 `public/aleph.json`을 생성하지만, `/data.json`을 생성하거나 학습 메모를 정적 파일에 복사하지 않습니다. Vercel의 `/api/training-notes/:id` rewrite는 동일한 함수에 메모 ID를 전달합니다.

`api/training-notes.js`는 서버 환경변수 `SUPABASE_URL`과 `SUPABASE_SECRET_KEY`로 `public.training_notes`를 읽고 씁니다. 서버 함수는 먼저 `src/verify-login.mjs`로 학생의 Supabase 접근 토큰을 검증한 뒤, 서버 전용 키 클라이언트로 DB에 접근합니다. 이 클라이언트는 RLS를 우회하므로 사용자 소유 메모의 모든 읽기·수정·삭제는 반드시 검증된 사용자 ID 조건으로 제한합니다. 브라우저 JWT는 DB 요청 Authorization 헤더로 전달하지 않습니다. Vercel 서버 환경변수 `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_PUBLISHABLE_KEY`, `AUTH_COOKIE_SECRET` 설정 방법과 migration·운영 확인 절차는 위의 시작 틀 문서 및 5단계 내용을 따릅니다. 실제 DB에 접속하거나 migration을 실행하지 않았습니다.

## 가상 판정기와 재실행 방법

`src/decider.mjs`는 `docs/DECIDER_REQUEST.md` 계약의 18개 요청 키와 `signals`, `stepUp`, `recentEvents`의 허용 필드만 검사합니다. `role`, `identity`, `device`나 계약 밖 클라이언트 헤더는 신뢰 입력으로 취급하지 않습니다. 신호 출처가 `judge_fixture`인 로컬 가상 사건에만 시각·네트워크·행동 규칙을 적용합니다. 다른 출처, unknown, 누락·불명확한 신호는 정상값으로 보충하지 않고 `step_up`으로 보냅니다. 평소와 다른 시간·처음 보는 네트워크·최근 60초 안에 자료 10건 이상 읽기가 결합된 가상 사건은 `step_up/step_up_required`; 정상·지역만 다른 가상 사건은 `allow/approved`; 미등록 기기는 기존 규칙대로 `deny/device_not_registered`입니다. `RULE_IDS`는 `device_registered`, `step_up_required`입니다.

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

판정기 계약의 `at`은 요청 시각입니다. `stepUp.verified`와 `authAgeSeconds`도 같은 주체의 로그인 완료 시각이나 새 로그인 뒤 요청을 연결하지 않습니다. 따라서 실제 자료 접근 차단, 재로그인 확인 및 새 로그인 후 요청 재판정은 **미실행**입니다. 계약이 준비된 환경에서만 실측해야 하며 토큰 원문은 기록하지 않습니다.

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
\`src/resource-zone-policy.mjs\`는 자료 서비스의 명시된 메모 경로와 공지 읽기만 허용하고, 강사·관리자 구역, 공지 쓰기, 경로 조작, 등록되지 않은 경로를 거부합니다. 세부 테스트는 \`npm.cmd run test:security\`에 포함됩니다.

## 9단계 저장점: 조회 폭주 신호
조회 폭주 탐지는 사용자별 10분 창의 120건 초과를 감지해 회수 제안을 반환합니다. 실제 기기 회수나 실계정 접속 차단을 수행한다고 표시하지 않습니다. 운영 엔진 연결 실측은 별도 확인 대상입니다.

## 10단계 저장점: 백업에서 자료실을 되살립니다

### 기능 범위와 기준
이 저장소의 10단계 기능은 서로 다른 두 복구 범위를 분리합니다.

1. 정책 복구는 \`recovery/policy.snapshot.json\`과 \`recovery/policy.snapshot.json.sha256\`을 기준으로 합니다. 스냅샷은 9단계 코드·설정 및 저장소에 있는 DB 정책 migration을 기록한 저장소 기준선입니다. \`liveDatabaseExport: false\`이므로, **실제 Supabase 운영 DB에서 정책을 추출해 만든 사본이라고 주장하지 않습니다.** 운영 DB가 이 기준선과 일치하는지는 \`docs/STAGE10_POLICY_CHECK.sql\`을 Supabase SQL Editor에서 실행해 확인해야 합니다.
2. 침공 시나리오는 \`recovery/policy.intruded.fixture.json\`입니다. \`decider.ruleSemantics.device_registered\` 한 항목만 의도적으로 바꿨습니다. 정책 검증은 SHA-256 불일치·사본 누락·JSON 오류에서 중단합니다.
3. 정책 복구는 운영 정책이나 운영 DB를 수정하지 않습니다. 시험 정책과 검증된 사본의 차이를 먼저 출력하고, 별도 \`.restored.json\` 파일 및 로컬 감사 JSONL만 생성합니다. 기존 감사 JSONL은 추가 기록 방식으로 보존합니다. 이미 존재하는 복구 출력 파일은 덮어쓰지 않습니다.

### 정책 복구 실행
프로젝트 루트 PowerShell에서 미리보기부터 실행합니다.

\`\`\`powershell
npm.cmd run recovery:check -- --snapshot recovery/policy.snapshot.json --candidate recovery/policy.intruded.fixture.json
\`\`\`

정상 미리보기는 기준 버전 \`stage9-baseline\`, Stage 9, 사본 SHA-256, 변경 1건과 변경 경로·이전값·복구값을 보여 줍니다. 예상 변경 경로는 \`decider.ruleSemantics.device_registered\` 하나입니다.

사전 차이를 확인한 뒤 시험 정책의 복구 사본을 만듭니다.

\`\`\`powershell
npm.cmd run recovery:check -- --snapshot recovery/policy.snapshot.json --candidate recovery/policy.intruded.fixture.json --write-copy --output recovery/policy.restored.json --audit recovery/policy-restore.audit.jsonl
\`\`\`

이 명령은 검증된 정책을 별도 파일에 복사하고 감사 기록을 추가합니다. 실제 \`src/decider.mjs\`, \`aleph.config.json\`, Supabase 권한을 변경하지 않습니다. 실제 운영 정책 변경은 이 절차의 범위가 아닙니다.

### Supabase 백업 및 단일 메모 복구
복원 경로는 \`POST /api/training-notes/:id/restore\`입니다. 서비스 이름은 \`notes\`이며 \`aleph.config.json\`의 \`allowedRoutes\`와 \`restoreRoute\`, \`src/resource-zone-policy.mjs\`, \`vercel.json\`에 같은 경로를 등록했습니다. Vercel은 이를 \`api/training-notes-restore.js\`로 전달합니다.

복원 요청은 기존 Supabase 로그인 토큰 검증, 같은 출처 POST, 기존 승인 기기 쿠키 검증을 통과해야 합니다. 복원 API는 요청 본문으로 대체할 메모 내용을 받지 않습니다. 인증된 사용자 ID와 메모 ID로 비공개 사본 하나를 조회하고, 메모 ID·소유자 ID·제목·내용의 SHA-256을 다시 검증한 뒤 DB의 단일 트랜잭션 함수 \`restore_training_note_from_backup\`을 호출합니다. 대상 한 건만 같은 \`public_id\`와 소유자로 갱신 또는 재생성하고 감사 행을 추가합니다. 충돌이나 해시 불일치는 전체 트랜잭션을 중단합니다. 백업·감사 테이블은 브라우저 역할에 권한을 주지 않으며 감사 테이블에는 UPDATE·DELETE 권한을 주지 않습니다.

**아직 Supabase migration 및 B 계정 백업은 실행하지 않았습니다.** 다음 순서로 적용합니다.

1. Supabase SQL Editor에서 \`supabase/migrations/20261218130000_stage10_note_recovery.sql\` 전체를 실행합니다.
2. 시험 계정 B로 자료실에 로그인해 첫 화면을 열어 네 개 가상 메모가 B 소유 복사본으로 생성됐는지 확인합니다. 해당 기기도 기존 관리자 승인 상태여야 합니다.
3. \`docs/STAGE10_BACKUP_B.sql\`에서 이메일 자리표시자 \`REPLACE_WITH_TEST_ACCOUNT_B_EMAIL\`만 실제 시험 계정 B 이메일로 바꿔 실행합니다. 이 SQL은 B 소유의 가상 메모 중 하나(우선순위: 과제, 포트폴리오, 아침 리추얼, 훈련 행정 자료)를 한 건만 백업합니다.
4. SQL 결과의 \`source_note_public_id\`, \`owner_id\`, \`content_sha256\`를 확인합니다. 아래 복구 대상 ID는 실제 결과를 받은 뒤 기입합니다.

| 항목 | 현재 값 |
|---|---|
| 계정 | 시험 계정 B |
| 서비스 | \`notes\` |
| 경로 | \`POST /api/training-notes/:id/restore\` |
| 메모 ID (\`source_note_public_id\`) | **미실행 — Supabase 백업 SQL 결과 대기** |
| 소유자 ID | Supabase B 계정 UUID |
| 내용 SHA-256 | Supabase 백업 SQL 결과 |
| 테스트 데이터 | 공개 가상 시작 메모 중 1건 |

백업 SQL을 실행하기 전에 해당 메모를 수정·삭제하지 마세요. 백업 이후 시험 목적으로 메모를 수정하거나 삭제한 다음, B 계정으로 로그인한 같은 출처의 요청에 \`POST /api/training-notes/<B의 메모 UUID>/restore\`를 보내 복원합니다. 요청 JSON body는 보내지 않습니다. 응답은 메모 내용 대신 복원 ID·SHA-256·감사 이벤트 ID만 반환합니다.

### 복원 후 재시험 순서
아래 실계정 검증은 아직 실행하지 않았으며, 결과를 미리 PASS로 기록하지 않습니다.

1. A 계정에서 A 본인 메모 정상 조회가 HTTP 200인지 확인합니다.
2. B 계정이 A 메모 ID를 일반 조회하거나 복원하려 하면 HTTP 404인지 확인합니다. A 메모의 소유자·내용이 바뀌지 않아야 합니다.
3. B 계정으로 백업 대상 메모 한 건을 복원해 HTTP 200, 동일 메모 UUID, 동일 B 소유자 UUID, 백업과 동일한 내용 SHA-256을 확인합니다.
4. B 계정의 다른 메모들이 이전 ID·소유자·내용을 유지하는지 확인합니다.
5. \`training_note_recovery_audit\`에 해당 한 건의 새 복원 감사 행이 추가되고 기존 감사 행이 유지되는지 확인합니다.
6. A 정상 요청과 B→A 금지 요청을 다시 실행합니다. 정상 사용은 유지되고 타인 메모 접근·복원은 계속 404여야 합니다.

로컬 회귀 테스트는 다음 명령으로 다시 실행합니다.

\`\`\`powershell
npm.cmd run test:auth
npm.cmd run test:stage10
npm.cmd run test:security
\`\`\`

이 테스트는 mock DB와 합성 요청을 사용하는 자동화 테스트입니다. Supabase 운영 DB 복구, A/B 계정의 실제 브라우저 재시험, 공식 심판 판정과는 구분합니다. 운영 재시험은 위의 실계정 순서로 별도 실행한 뒤에만 완료로 기록합니다.

### 10단계 시험 및 미실행 기록
- 저장소 정책 스냅샷과 해시: 파일 생성 완료, 실제 DB와의 일치 확인은 미실행.
- 단일 규칙 침공 fixture: 파일 생성 완료, 자동 테스트에 포함.
- 정책 복구 미리보기·별도 사본·로컬 감사 추가: 코드와 자동 테스트 추가, 실제 로컬 명령 실행은 미실행.
- B 가상 메모 백업·ID/소유자/내용 해시 확인: Supabase SQL 제공, 실제 실행 미실행.
- B 메모 복구 API: 코드 및 mock 회귀 테스트 추가, 운영 DB migration·실계정 복원 미실행.
- 복구 후 A/B 정상·금지 요청 재시험: 미실행.
- Vercel 배포 및 공식 심판 점수: 미확인.

새 checkout 검증은 \`npm install\` 또는 \`npm ci\` 후 수행합니다. 제출 JSON은 \`npm.cmd run bundle\`이 생성합니다. 이 명령은 저장소 self-check 결과를 기록할 뿐 공식 심판 통과 증거가 아닙니다. \`bundle-notes.json\`이 없으면 추적 파일 \`bundle-notes.example.json\`을 사용하지만, 실제 실행한 점검 내용은 본인이 확인해 수정해야 합니다. \`artifacts/submission.json\`, 로컬 감사 파일, 복구 결과 파일은 Git에 커밋하지 않습니다.

