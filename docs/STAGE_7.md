# 7단계 저장점 — 평소와 다른 접속은 다시 확인합니다

## 구현 범위

- `src/decider.mjs`는 계약 v1의 요청 필드 18개 이름과 중첩 `signals`, `stepUp`, `recentEvents` 형식을 검사합니다. 계약 밖의 `role`, `identity`, `device`나 헤더 값은 신뢰 신호로 읽지 않습니다.
- 계약 밖 필드가 추가된 요청은 형식이 맞지 않으므로 정상 허용하지 않고 `step_up`으로 보냅니다. 따라서 위조 헤더 값은 접속 정보로 승격되지 않습니다.
- `signals.source: "judge_fixture"`는 문서에서 정의한 로컬 가상 사건에만 사용합니다. 실제 경로의 `source: "none"`, `region/network: "unknown"`이나 누락된 지역·시각·네트워크·행동, 출처 불명 신호를 정상값으로 채우지 않고 `step_up`으로 보냅니다.
- 등록 기기 규칙은 유지합니다. 등록 정보가 `true`가 아니면 기존처럼 `deny/device_not_registered`입니다.
- 평소와 다른 시각, 처음 보는 네트워크, 최근 60초 내 10건 이상 자료 읽기가 모두 결합된 가상 요청은 `step_up/step_up_required`입니다. 지역 단독으로 영구 차단하지 않습니다. 응답은 계약의 다섯 필드이며 모든 규칙 이름은 `RULE_IDS`에 있습니다.
- 저장소에는 실제 엔진의 클라이언트 헤더 처리 경로가 없어, 헤더 값이 신뢰되는 접속 정보로 변환되는지는 확인하지 않았습니다.

## 재로그인 및 실제 자료 보호

현재 요청 계약의 `at`은 요청 시각입니다. `stepUp.verified` 및 `stepUp.authAgeSeconds`는 동일 주체의 로그인 완료 시각이나 새 로그인 뒤 요청을 연결하지 않습니다. 따라서 가상 사건 시험만 구현하며 실제 재로그인 전 자료 차단·새 로그인 후 요청 재판정은 **미실행**입니다. 계약이 준비된 환경에서만 동작을 실측하고, 토큰 원문은 기록하지 않습니다.

`npm run decider:test` 및 `npm run fixture:7`은 가상 요청 연습이지 운영 심판이나 실제 접속 차단 증거가 아닙니다. 기대 결과: 정상 `allow`, 복합 이상 `step_up`, 지역만 다름 `allow`, 미등록 기기 `deny`; 계약 밖 위조 헤더를 추가한 입력은 형식 위반이므로 `step_up`입니다.

## 설치·확인 순서

```powershell
npm.cmd install
npm.cmd run decider:test
npm.cmd run fixture:7
npm.cmd run test:stage7
npm.cmd run bundle
```

번들은 변경 내용을 `7단계 저장점`으로 커밋하고 작업 트리가 깨끗한지 확인한 뒤 생성합니다. `bundle-notes.json`과 `artifacts/submission.json`은 커밋하지 않습니다. 이 문서는 명령 실행 결과를 주장하지 않습니다.

## 이번 갱신

입력 키 집합을 계약의 18개 이름과 정확히 비교하도록 정렬 기준을 고쳤습니다. 기존 비교는 정렬된 요청 키와 정렬되지 않은 계약 키를 비교해 정상 요청까지 형식 오류로 처리할 수 있었습니다. 위조 헤더 fixture의 기대값도 계약에 없는 추가 입력이므로 `step_up`으로 바로잡았습니다. 가상 검증 코드 및 테스트는 실행 전이며, 재로그인 연결과 실제 자료 차단은 미실행입니다.
