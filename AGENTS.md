# 방어전 코딩 에이전트 공통 규칙

## 작업 범위
- 한 번에 하나의 제작 요청에서 요구한 변경만 구현합니다. 시작 전에 수정할 파일과 이유를 한 줄로 알립니다.
- 먼저 현재 코드·문서·테스트를 확인합니다. 과거 단계에서 작동하던 기능, 공개 가상 메모, 학습 데이터와 무관한 작업은 보존합니다.
- 요청한 파일 밖의 변경이 필요하면 이유와 범위를 먼저 밝히고, 불필요한 파일은 수정하지 않습니다.
- 코드와 문서의 설명이 다르면 추측으로 맞추지 말고 실제 구현·계약·테스트를 대조합니다. 확인하지 않은 기능을 구현되었다고 쓰지 않습니다.

## 단계별 계약과 판정기
- 6단계부터 `src/decider.mjs`를 수정할 때는 `docs/DECIDER_REQUEST.md`의 요청·응답 계약을 먼저 읽습니다. `request.deviceRegistered`, `request.stepUp`, `request.signals` 등 계약에 있는 값만 사용합니다. 계약에 없는 `request.device`, `request.identity`, `request.geo`, `request.role` 객체를 새로 만들거나 신뢰 입력으로 사용하지 않습니다.
- `decide(request)`의 함수 이름·인자와 5개 응답 필드(`schema`, `requestId`, `decision`, `reasonCode`, `ruleIds`)를 임의로 바꾸지 않습니다.
- 기존 우선순위를 보존합니다. 미등록 기기는 `deny/device_not_registered`로 거부해야 하며, 유효한 재확인 결과와 Stage 7 이상 행동 판정의 순서를 바꿀 때는 계약·기존 테스트를 모두 확인합니다. Stage 6/11의 호환 요청 경로를 Stage 7 가상 신호 처리와 혼동해 제거하지 않습니다.
- Stage 7의 시간 신호는 `request.signals.hour`를 사용합니다. `request.at`을 현재 시각 또는 이상 시간의 대체 입력으로 계산하지 않습니다. 복합 이상 판정, 누락·불명확 신호 및 재확인 우선순위는 `docs/DECIDER_REQUEST.md`, `scripts/fixture-7.mjs`, `scripts/decider-test.mjs`와 대조합니다.
- `npm run decider:test`와 `npm run fixture:7`은 가상 요청 연습입니다. 통과 결과를 실제 심판 판정, 실제 사용자 접속, 운영 차단 성공으로 보고하지 않습니다.

- 9단계 `src/detect.mjs`를 수정할 때는 `docs/DETECT_EVENTS.md`의 사건 형식과 임계값을 먼저 읽습니다. `npm run detect:test`가 통과해도 운영 반 엔진의 사건 전달·접속 회수 기능이 연결됐다고 쓰지 않습니다.
- Stage 10 복구는 백업 해시·소유권 확인·트랜잭션·감사 기록을 각각 확인합니다. mock DB 자동화 테스트 통과만으로 실제 Supabase 복구가 검증됐다고 쓰지 않습니다.
- Stage 11 설치 여부나 standalone 실행 여부는 기기 신뢰 증거가 아닙니다. 관리자 승인·각 API의 서버 측 소유권 검사는 화면 상태와 별도로 유지합니다.

## 시험과 보고
- 실행 가능한 환경에서는 변경 파일에 맞는 테스트를 직접 실행하고, 명령·실제 결과·실행 환경을 구분해 보고합니다. 실행하지 못한 명령은 미실행이라고 표시합니다.
- 테스트 통과, GitHub Actions 통과, Vercel 배포, Supabase 운영 확인, 외부 심판 판정은 서로 다른 증거입니다. 확인한 항목만 완료로 보고하고 서로 대신하지 않습니다.
- 가상 fixture·mock DB·로컬 loopback API의 결과를 운영 트래픽 결과로 표현하지 않습니다. 기대 결과와 실제 결과를 구분하고, 오류가 나면 첫 오류와 이번 변경을 근거로 다음 한 가지 수정만 제안합니다.
- 사용자가 직접 확인해야 하는 배포 화면이나 Supabase 설정이 있을 때만 필요한 위치와 확인 방법을 안내합니다. 에이전트 환경에서 실행할 수 있는 일상적인 테스트를 불필요하게 사용자에게 다시 요청하지 않습니다.
- 화면 조작이 실제 검증에 필요한 경우에만 확인할 화면·정상 결과·거부되어야 할 결과를 구체적으로 안내합니다.

## 비밀정보와 저장소
- 비밀번호, 토큰, 서버 전용 키, 기기 개인키, 실사용자 개인정보, 메모 본문을 코드·로그·답변·Git·제출 묶음에 넣지 않습니다. 설정값이 필요하면 공식 설정 화면의 비밀 입력란에서 사용자가 직접 입력하도록 안내하며 값 자체를 요구하거나 다시 출력하지 않습니다.
- 저장점 작업을 요청받으면 `README.md`의 현재 구현·확인된 기능·재실행 방법을 실제 코드와 대조해 갱신합니다. 기존 단계별 기록은 보존하며, 확인하지 않은 기능이나 시험을 완료로 승격하지 않습니다.
- `aleph.config.json`의 단계, 배포 주소, 로그인 발급자 정보, 허용 경로, 5단계 이후 원본 API 주소를 구현과 대조합니다. `src/decider.mjs`의 `RULE_IDS`에는 현재 구현한 규칙 이름만 둡니다.
- `aleph.config.json`의 `judgeIssuer`는 운영 측이 제출 ZIP을 만들 때 채운 심판 접수 서버 주소입니다. 학생 요청으로 변경하거나 다른 발급자 주소로 대체하지 않습니다.

## 제출 묶음과 공격 점검
- src/attack-check.mjs는 npm run bundle에서 호출하는 제출 환경용 자기 점검입니다. Stage 6 이상에서 판정기 가상 fixture를 실행합니다. Stage 3~6은 실제 메모 조회 두 건을 각각 not_run으로 기록하고, Stage 7은 두 조회 항목을 만들지 않습니다. Stage 8 이상에서 공개 HTTPS 호스트가 유효하면 익명 전체 조회 GET과 다른 사용자 메모 ID 단건 GET을 순서대로 전송합니다. 첫 요청은 credentials: omit, 두 번째 요청은 제공된 실행 컨텍스트의 인증 쿠키가 있을 때 이를 사용하도록 credentials: include를 씁니다. 두 요청은 서로 다른 attackId와 동일한 caseId의 alephEvidence 태그를 각각 fetch 옵션에 넣고, 응답 HTTP 상태만 기록한 뒤 본문을 읽지 않고 취소합니다. GET 전송 실패·잘못된 공개 URL은 not_run입니다. 실제 운영 공격 시험으로 과장하지 않습니다.
- `npm run bundle`은 깨끗한 Git 작업 트리, origin 및 단계 기준 커밋, `aleph.config.json`, `RULE_IDS`, 설명 파일, 자기 점검 결과를 확인하고 `artifacts/submission.json`을 생성합니다. `bundle-notes.json`이 있으면 그것을, 없으면 `bundle-notes.example.json`을 사용합니다.
- 제출 묶음 생성기의 비밀값 패턴 검사는 생성될 JSON을 대상으로 합니다. 저장소 전체의 모든 파일을 검사하는 범용 비밀정보 스캐너라고 보고하지 않습니다. 커밋 전에는 실제 변경 파일과 diff를 확인하고, 별도로 가능한 비밀정보 점검 결과를 구분해 보고합니다.
- `bundle-notes.json`과 `artifacts/submission.json`은 커밋하지 않습니다. 비밀번호·토큰·개인키·서버 전용 키·실명·메모 본문도 제출 묶음에서 제외합니다.
- `npm run bundle`에서 오류가 나면 첫 오류를 확인하고 한 가지 원인만 수정한 뒤 다시 실행합니다. 실행하지 않은 점검은 미실행으로 남깁니다.


## 외부 심판 격리 환경 및 판정 피드백 반영

### Stage 12 제출 환경 제약

- 심판 격리 환경에서 실행되는 src/attack-check.mjs는 최소 의존성으로 유지합니다. api/* 서버 핸들러를 import하거나 그 핸들러를 통해 간접적으로 node:http, node:net, Supabase SDK가 번들에 유입되게 하지 않습니다. 로컬 loopback 서버를 열거나 node:http/node:net으로 자체 요청을 만들지 않습니다. 현재 점검기는 판정기와 fixture 검사만 import하고, 허용된 실측 요청은 런타임의 fetch를 사용합니다.
- 공개 앱 실측은 config.publicAppUrl을 파싱한 HTTPS 주소에 한정합니다. 사용자 이름·비밀번호가 URL에 포함되거나, IP 리터럴, localhost/local/internal/test/invalid/example 도메인인 경우 요청하지 않고 not_run으로 기록합니다. URL이 유효하지 않거나 fetch가 실패해도 성공으로 바꾸지 않습니다.
- Stage 8 이상에서 익명 전체 메모 조회와 타인 메모 단건 조회를 반드시 순차 GET으로 각각 기록합니다. 단건 조회는 회귀 테스트의 고정 외부 사용자 메모 ID를 대상으로 합니다. 실제 운영에서 그 ID가 타인의 기존 메모인지, 그리고 실행 컨텍스트가 인증·승인되었는지는 별개입니다. credentials: include가 실제 인증 쿠키를 제공하지 않아 응답이 401/403이면 인증·기기 게이트에서 막힌 것이므로 소유권 검사까지 검증했다고 보고하지 않습니다. 다른 사용자로 인증된 실측 요청이 404를 반환해야 소유권 차단까지 확인된 것입니다.
- Stage 3~6의 두 조회 항목은 각각 not_run이며, Stage 7은 두 항목을 만들지 않습니다. 재인증 및 복구 POST도 미실행으로 유지합니다.
- 실제 네트워크 요청마다 fetch 옵션에 다음 메타데이터를 반드시 포함합니다. caseId는 해당 결과 배열 항목의 attackId와 정확히 같아야 하며, 요청별 attackId를 재사용하지 않습니다. 두 GET의 순서를 유지합니다.

  fetch(url, { method: 'GET', alephEvidence: { caseId: attackId, requestKey: 'probe' } });

  이 메타데이터는 fetch 옵션의 alephEvidence 속성입니다. HTTP 헤더로 옮기거나, 실제 요청과 결과 기록에서 서로 다른 case ID를 사용하지 않습니다.
- 메모 API 응답은 상태 코드만 결과의 observed에 기록합니다. JSON 파싱, 응답 본문 로깅, 메모 제목·본문 추출·저장·제출을 하지 않습니다. 요청 종료 시 응답 본문 스트림을 취소합니다.
- 재인증 검증은 현재 요청 계약으로 동일 주체의 신뢰할 수 있는 로그인 완료 시각을 연결할 수 없어 실행하지 않습니다. 복구 POST는 쓰기 요청이므로 제한된 심판 환경에서 보내지 않습니다. 두 항목 모두 결과값은 정확히 not_run이며, pass·성공·HTTP 거부 실측으로 바꾸지 않습니다.
- Stage 12 화면의 브라우저 상관 ID와 API가 반환한 서버 requestId는 별개입니다. API 응답이 실제 서버 requestId를 제공하지 않으면 브라우저에서 만든 값을 서버 로그 ID나 서버 추적 ID로 보고하지 않습니다.

### 판정 피드백에서 확인한 오류와 재발 방지

- S12_BUNDLE_UNSUPPORTED: 제출 격리 환경에서 지원하지 않는 서버·Node 네트워크 의존성이 공격 점검 import 경로에 들어가지 않았는지 검사합니다. server API 핸들러 import, loopback 테스트 서버, node:http, node:net, 간접 Supabase SDK 의존성을 추가하지 않습니다.
- S12_SCREEN_MISMATCH: 익명 목록 GET과 타인 메모 단건 GET을 같은 제출에서 순서대로 각각 보냅니다. 각 실제 fetch 옵션의 alephEvidence.caseId가 그 요청 결과의 attackId와 같은지 확인합니다. 두 요청의 URL·메서드·순서·credentials 모드·증거 태그·응답 본문 미사용과 not_run 분기를 자동화 테스트로 검사합니다. 단건 응답이 401/403이면 인증·기기 단계 차단일 뿐 소유권 검사 증거가 아니며, 인증된 다른 사용자 컨텍스트에서 404가 나와야 소유권 차단이 실측된 것입니다.
- 판정기가 제공한 제한을 통과하기 위해 쓰기 요청을 시험한 것처럼 꾸미지 않습니다. 지원되지 않는 시험을 수행하지 못했다면 결과를 not_run으로 남기고, 외부 심판이 요구한 실측 범위와 구현이 제공하는 범위를 분리해 보고합니다.

### 제출 번들 Git 이력 처리

- scripts/bundle.mjs는 커밋 정보를 읽기 전용 Git 명령으로 조회합니다. 커밋은 git rev-parse HEAD, 마지막 커밋의 변경 경로는 git diff-tree --no-commit-id --name-only -r HEAD로 구합니다. 제출 환경에서 불필요한 Git 로그 명령이나 이력 변경 명령을 추가하지 않습니다.
- changedFiles는 마지막 커밋과 그 부모 커밋의 차이입니다. 제출하려는 구현 변경이 테스트 파일만이 아니라 실제 심판 대상 구현 파일에도 포함되는지 마지막 커밋의 경로 목록으로 확인합니다.
- 번들 생성은 깨끗한 작업 트리와 저장소 origin, 현재 단계 설정 등을 요구합니다. artifacts/submission.json은 생성 산출물이며 커밋하지 않습니다. 번들 생성 성공과 GitHub Actions 성공은 외부 심판의 최종 판정을 대신하지 않습니다.



## 추가 API 및 XDR 제안 규칙
- 공지 API는 `src/approved-student-access.mjs` 공통 게이트를 사용해 암호화 세션, 검증된 학생 신원, 현재 사용자 소유의 승인 기기를 모두 확인합니다. 공지는 읽기 전용이며 쓰기 요청을 허용하지 않습니다.
- 강사 권한은 클라이언트 role 필드가 아니라 서버의 `INSTRUCTOR_USER_IDS` allowlist로만 확인합니다. allowlist 미설정은 기본 거부입니다. 강사 CRUD를 구현했다고 보고하지 않습니다.
- XDR의 `response-plan.json`은 fixture 기반 차단 제안입니다. `proposal_only`를 유지하며 운영 방화벽·Supabase·기기 등록·ALEPH 판정기에 자동 적용하지 않습니다. XDR 분석기는 네트워크 호출을 추가하지 않습니다.


## 되돌리기
- 되돌리기를 요청받으면 `git status`와 `git diff`로 이번 작업의 변경과 기존 변경을 구분하고, 사라질 내용을 먼저 알립니다. 다른 변경과 학습 DB 자료는 보존합니다.
- `git reset --hard`를 사용하지 않습니다.
