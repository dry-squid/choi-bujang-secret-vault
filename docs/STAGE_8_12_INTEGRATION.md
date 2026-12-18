# 8~12단계 통합 기능 안내

## 통합 원칙
- Supabase 인증, 암호화 세션 쿠키, 기기 등록, 사용자별 training_notes 격리 및 기존 마이그레이션을 유지합니다.
- 동료 저장소의 개인 메모 백업, 테스트 계정, 감사 원본, 가상 사용자 데이터, Supabase/Vercel 식별자는 가져오지 않습니다.
- 복구 기능은 운영 DB나 실시간 정책을 직접 변경하지 않습니다. 해시가 검증된 정책 스냅샷으로 별도 복구 사본만 만듭니다.

## XDR 6종
brute-force, web-injection, known-cve, persistence, privilege, exfiltration 판정 모듈은 각자 격리된 decide.mjs로 실행합니다. 입력은 저장소의 합성 fixture이며 실제 공격이나 운영 로그가 아닙니다.

```powershell
npm.cmd run test:xdr
npm.cmd run xdr:run -- brute-force
npm.cmd run xdr:run -- web-injection
npm.cmd run xdr:run -- known-cve
npm.cmd run xdr:run -- persistence
npm.cmd run xdr:run -- privilege
npm.cmd run xdr:run -- exfiltration
```

## 복구 사본
10단계에는 `recovery/policy.snapshot.json`과 해시 파일을 저장소 정책 기준선으로 둡니다. 이 사본은 현재 저장소 규칙·경로와 DB migration 기준이며 실제 Supabase 권한 추출본은 아닙니다. 운영 DB 대조는 `docs/STAGE10_POLICY_CHECK.sql`로 별도 확인합니다. 기본 동작은 미리보기뿐입니다.

```powershell
npm.cmd run recovery:check -- --snapshot recovery/policy.snapshot.json --candidate recovery/policy.intruded.fixture.json
```

사본을 실제로 생성하려면 `--write-copy --output recovery/policy.restored.json --audit recovery/policy-restore.audit.jsonl`을 추가합니다. 정확한 변경 필드와 이전·복구 값이 실행 전에 표시됩니다. 출력은 별도 파일이며 입력 스냅샷·침공 fixture·실제 운영 정책을 덮어쓰지 않습니다. 이전 감사 기록은 JSONL 끝에 추가됩니다.

## 단일 가상 메모 복원 (10단계)
`supabase/migrations/20261218130000_stage10_note_recovery.sql`을 Supabase SQL Editor에서 적용한 뒤 `docs/STAGE10_BACKUP_B.sql`로 B 계정의 가상 메모 한 건을 백업합니다. 실제 ID·소유자·SHA-256은 SQL 결과를 기준으로 README에 기록해야 합니다. API는 `POST /api/training-notes/:id/restore`이며 기존 로그인·승인 기기 검증을 재사용합니다. 복원은 B 자신의 백업 하나만 대상으로 하고 ID·소유자·내용 SHA-256을 다시 검증합니다. 메모 복구와 감사 행 추가는 DB 트랜잭션 하나이며 기존 감사 기록은 수정·삭제하지 않습니다. Migration 및 실제 A/B 계정 재시험은 학생이 Supabase에서 실행하기 전까지 미실행입니다.

## 보안 작전실
로그인 후 `/war-room.html`에 접속합니다. API는 GET만 허용하고 기존 Supabase 토큰 검증을 재사용합니다. 보고서에는 메모 제목·본문, 이메일, 토큰, 비밀키를 넣지 않습니다.

## 아직 구현 상태를 확인해야 하는 항목
작전실은 구현되지 않은 기능을 통과로 위장하지 않습니다. 자료 구역 정책(Stage 8)은 판정기에 연결되어 공지 쓰기·강사 구역·미등록 경로를 거부합니다. 조회 폭주 탐지(Stage 9)는 사용자별 10분 창에서 120건 초과 시 회수 제안만 반환하며 실제 기기 회수는 하지 않습니다. 복구 스냅샷이 없으면 Stage 10은 미설정, Stage 11은 기기 등록 API의 존재 여부만 표시합니다. 41종 공격 총공세나 외부 심판 결과는 이 저장소에서 확인할 수 없으며, 작전실의 PASS는 합성 점검 결과이지 외부 심판 통과나 운영 전체의 보안 인증이 아닙니다.
