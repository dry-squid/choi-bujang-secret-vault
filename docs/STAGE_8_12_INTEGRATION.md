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
복구 전용 스냅샷과 SHA-256 파일을 운영자가 별도로 준비해야 합니다. 예시 실행은 아래와 같으며 기본 동작은 미리보기뿐입니다.

```powershell
node scripts/recovery-tool.mjs --snapshot recovery/policy.snapshot.json --candidate recovery/current-policy.json
```

사본을 실제로 생성하려면 `--write-copy --output recovery/current.restored.json --audit recovery/audit.jsonl`을 추가합니다. 출력은 별도 파일이어야 하며 입력 스냅샷이나 현재 정책 파일을 덮어쓰지 않습니다.

## 보안 작전실
로그인 후 `/war-room.html`에 접속합니다. API는 GET만 허용하고 기존 Supabase 토큰 검증을 재사용합니다. 보고서에는 메모 제목·본문, 이메일, 토큰, 비밀키를 넣지 않습니다.

## 아직 구현 상태를 확인해야 하는 항목
작전실은 구현되지 않은 기능을 통과로 위장하지 않습니다. 자료 구역 정책(Stage 8)은 판정기에 연결되어 공지 쓰기·강사 구역·미등록 경로를 거부합니다. 조회 폭주 탐지(Stage 9)는 사용자별 10분 창에서 120건 초과 시 회수 제안만 반환하며 실제 기기 회수는 하지 않습니다. 복구 스냅샷이 없으면 Stage 10은 미설정, Stage 11은 기기 등록 API의 존재 여부만 표시합니다. 41종 공격 총공세나 외부 심판 결과는 이 저장소에서 확인할 수 없으며, 작전실의 PASS는 합성 점검 결과이지 외부 심판 통과나 운영 전체의 보안 인증이 아닙니다.
