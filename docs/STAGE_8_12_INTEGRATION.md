# 8~12단계 통합 기능 안내

## 통합 원칙
- Supabase 인증, 암호화 세션 쿠키, 승인 기기 등록, 사용자별 training_notes 격리 및 기존 migration을 유지합니다.
- 다른 저장소의 개인정보·실계정 자료·감사 원본·Supabase/Vercel 식별자는 가져오지 않습니다.
- 자동 검사는 테스트 전용 합성 데이터를 사용합니다. 운영 DB·기기·메모를 변경하는 시나리오는 명시적으로 별도 실행합니다.
- 작전실 PASS는 해당 검사 범위만 의미합니다. 테스트·실측 API·운영 DB·외부 심판의 증거를 서로 대체하지 않습니다.

## XDR 6종
brute-force, web-injection, known-cve, persistence, privilege, exfiltration 판정 모듈은 각자 격리된 decide.mjs로 실행합니다. 입력은 저장소의 합성 fixture이며 실제 공격이나 운영 로그가 아닙니다.

    npm.cmd run test:xdr
    npm.cmd run xdr:run -- brute-force
    npm.cmd run xdr:run -- web-injection
    npm.cmd run xdr:run -- known-cve
    npm.cmd run xdr:run -- persistence
    npm.cmd run xdr:run -- privilege
    npm.cmd run xdr:run -- exfiltration

npm.cmd run warroom:report는 6개 모듈의 fixture를 메모리에서 실행해 응답 형식과 block/alert/record 건수를 요약합니다. result.json 파일을 생성하거나 운영 로그에 접속하지 않습니다. 이 저장소의 6개 XDR fixture 158건은 챌린지 외부 41종 총공세 시험과 다른 묶음입니다.

## 복구 사본
10단계의 recovery/policy.snapshot.json과 SHA-256 파일은 저장소 정책 기준선입니다. 실제 Supabase 권한 내보내기가 아닙니다. 운영 DB 대조는 docs/STAGE10_POLICY_CHECK.sql로 별도 확인합니다. 기본 동작은 미리보기뿐입니다.

    npm.cmd run recovery:check -- --snapshot recovery/policy.snapshot.json --candidate recovery/policy.intruded.fixture.json

사본을 실제로 생성하려면 --write-copy --output recovery/policy.restored.json --audit recovery/policy-restore.audit.jsonl을 추가합니다. 출력은 별도 파일이며 입력 스냅샷·침공 fixture·실제 운영 정책을 덮어쓰지 않습니다. 복구 파일과 감사 JSONL은 로컬 전용이며 Git에 커밋하지 않습니다.

## 단일 가상 메모 복원 (10단계)
supabase/migrations/20261218130000_stage10_note_recovery.sql을 Supabase SQL Editor에서 적용한 뒤 docs/STAGE10_BACKUP_B.sql로 B 계정 소유의 가상 메모 한 건을 백업합니다. API는 POST /api/training-notes/:id/restore이며 로그인·승인 기기·소유자·SHA-256 검증을 다시 수행합니다. 복구와 append-only 감사 행 추가는 DB 트랜잭션 하나입니다. Migration 및 실제 A/B 계정 재시험은 Supabase에서 실행하고 증거를 확인하기 전까지 미실행입니다.

## 12단계 탈환 작전실

### 화면과 API 경계
- 화면: /war-room.html
- API: GET /api/war-room
- 작전실 API는 학생 로그인 검증에 더해 현재 브라우저의 bb_device 토큰 해시가 해당 사용자 소유의 device_registrations 행에서 approved 상태인지 확인합니다. 로그인만 되어 있고 승인 기기가 아니면 403으로 거부합니다.
- 응답에는 서버가 발급한 requestId와 검사 시각이 포함됩니다. 응답은 Cache-Control: no-store입니다.
- 화면은 메모 제목·본문, 이메일, 사용자 ID, 쿠키, 토큰, 비밀키를 출력하지 않습니다. 증거 JSON에도 개인 자료를 넣지 않습니다.

### 서버 요약과 증거 유형
- 판정기: RULE_IDS, 등록 정상 요청, 미등록 기기, 복합 이상, 행동 사건 누락의 합성 요청과 기대/실제 판정.
- 자료 구역: 공지 읽기 허용과 공지 쓰기 거부를 로컬 정책 함수에 대한 합성 호출로 검사합니다.
- 탐지·회수: 121건의 합성 조회를 10분 창에 넣어 회수 제안 여부를 확인합니다. 탐지기는 propose_revocation만 반환하며 실제 기기 회수는 하지 않습니다.
- 복구: 저장소 정책 스냅샷의 policyVersion, 단계, 원본 커밋, SHA-256을 표시합니다. 현재 스냅샷은 stage9-baseline이며 실제 Supabase DB 백업 또는 복구 완료를 의미하지 않습니다.
- XDR: 6개 모듈의 합성 경보 158건을 메모리에서 실행해 유효 응답과 action 건수를 요약합니다.
- 외부 41종 총공세: 현재 저장소에는 심판 측 41종 입력 정의와 실행 결과가 없으므로 0/41 실행, 41 미실행으로 표시합니다. 이를 임의로 PASS 처리하지 않습니다.

### 브라우저 실제 API 표
화면의 실측 API 점검 실행은 다음 안전한 요청만 보냅니다.

| 단계 | 요청 | 기대 응답·의미 |
|---|---|---|
| 1 | GET / | HTTP 200, 공개 앱 셸 응답 |
| 2 | GET /data.json | HTTP 200, 공개 메모 배열 0건 |
| 3 | 세션 쿠키를 포함한 GET /api/auth/session | 로그인 상태면 HTTP 200 |
| 4 | 쿠키를 제외한 GET /api/auth/session | HTTP 401 |
| 5~6 | 고정된 존재하지 않는 UUID에 대한 메모 GET, 쿠키 포함/제외 | 승인된 세션은 404 NOTE_NOT_FOUND로 인증·기기 게이트 통과를 확인. 비로그인은 401/403 |
| 7 | 판정기 합성 fixture | 실제 API가 아닌 저장소 내부 합성 판정 |
| 8 | 자료 구역 정책 함수 | 실제 HTTP 경로가 아닌 저장소 내부 합성 정책 호출 |
| 9 | 탐지 함수 | 실제 사건 수집 API가 아닌 121건 합성 이벤트 실행 |
| 10 | 쿠키 없는 빈 본문의 복구 POST | 401/403, 인증 단계에서 거부되어 복구 DB 작업 없음 |
| 11 | GET /manifest.webmanifest, GET /sw.js | 두 정적 자산 모두 HTTP 200 |

5단계 점검은 사용자 메모 목록을 읽지 않습니다. 존재하지 않는 고정 UUID를 조회하기 때문에 메모를 표시하거나 초기 가상 메모를 생성하지 않습니다. 10단계 점검은 인증 없는 요청만 보내며 실제 복구를 호출하지 않습니다.

표의 요청 ID는 브라우저가 각 점검 전에 생성하는 상관 ID입니다. API 자체가 추적 ID를 반환하지 않는 항목에서 서버 로그 ID로 오해하면 안 됩니다. /api/war-room 응답에는 별도의 서버 요청 ID가 있습니다. 확인 시각·기대 결과·실제 HTTP 상태·안전하게 축약한 오류 코드만 증거 JSON으로 내보냅니다.

다음은 작전실에서 자동으로 실행하지 않으며 별도 증거가 필요합니다.
- 실제 심판 접수 서버의 41종 공격 시험
- Supabase에서의 실제 기기 승인/회수, 메모 백업·복구, 복구 후 재조회와 감사 행 확인
- 실제 운영 이벤트 수집·기기 회수 집행
- 사용자별 실계정으로 수행하는 1~11단계 전체 정상·금지 동작 재시험

## 출처
ALEPH SDP 엔진은 요청·응답 계약과 심판 접수 엔진 제공 주체입니다. 이 저장소의 src/decider.mjs, src/detect.mjs, src/war-room.mjs, API 경계, UI와 테스트는 학생 프로젝트 측 구현입니다. 엔진 제공 기능과 학생 코드의 결과를 혼동하지 않습니다.


## 공지 및 강사 구역 API (동료 저장소와 비교해 추가)

- `GET /api/notices`: 승인된 학생에게 공개 반 공지 목록을 반환합니다.
- `GET /api/notices?id=:id`: 허용된 공지 ID 한 건만 반환합니다. 알 수 없는 ID는 404입니다.
- 공지 경로는 읽기 전용입니다. POST/PUT/DELETE는 거부합니다.
- 두 공지 API는 `bb_session` 인증 세션과 Supabase `device_registrations`의 현재 사용자 소유 `bb_device` SHA-256 해시가 `approved`인지를 함께 확인합니다.
- `GET /api/instructor`는 `INSTRUCTOR_USER_IDS` 환경변수에 명시한 UUID만 통과하는 강사 권한 확인 경로입니다. 기본 설정(allowlist 미설정)은 거부입니다. 이 엔드포인트는 권한 확인만 제공하며 강사 데이터 관리 CRUD는 제공하지 않습니다.
- 이 작업은 기존 `src/resource-zone-policy.mjs`의 공지 GET 허용·공지 쓰기 거부 정책을 실제 서버 경로에 연결합니다. 학생 판정기의 강사 구역 차단 규칙은 바꾸지 않습니다.

## XDR 경보 읽기 및 차단 제안

`npm run xdr:read -- <moduleKey>`는 fixture의 경보를 메타데이터로 요약하고 비밀값처럼 보이는 텍스트를 가립니다. `npm run xdr:respond -- <moduleKey>`는 `decide.mjs` 결과 중 block 및 신뢰도 0.85 이상이며 IP 형식이 유효한 항목에 대해 1시간 만료의 제안 계획을 만듭니다. 결과는 `response-plan.json`에 기록됩니다.

이는 저장소의 합성 fixture 전용 제안입니다. 방화벽·서버·기기 등록 DB·ALEPH 판정기에 자동 적용하지 않습니다. 실제 네트워크 차단으로 보고하지 않습니다.

