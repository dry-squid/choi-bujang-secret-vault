import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { decide, RULE_IDS } from './decider.mjs';
import { detect } from './detect.mjs';
import { evaluateResourceZone } from './resource-zone-policy.mjs';
import { verifyPolicySnapshot } from './recovery.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const MODULES = ['brute-force', 'web-injection', 'known-cve', 'persistence', 'privilege', 'exfiltration'];
const now = () => new Date().toISOString();
const uuid = () => randomUUID();
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);

function safeJson(path, fallback = null) {
  try { return JSON.parse(readFileSync(path, 'utf8')); } catch { return fallback; }
}

function makeRow(stage, name, source, status, detail, evidence = {}) {
  return {
    stage, name, source, status, detail,
    requestId: evidence.requestId ?? null,
    checkedAt: evidence.checkedAt ?? null,
  };
}

async function runDecisionProbe({ name, request, expectedDecision, expectedReasonCode }) {
  const checkedAt = now();
  const actual = await decide(request);
  const passed = actual?.decision === expectedDecision
    && actual?.reasonCode === expectedReasonCode
    && Array.isArray(actual.ruleIds)
    && actual.ruleIds.every(rule => RULE_IDS.includes(rule));
  return {
    name,
    source: 'synthetic_fixture',
    status: passed ? 'pass' : 'fail',
    requestId: request.requestId,
    checkedAt,
    expected: { decision: expectedDecision, reasonCode: expectedReasonCode },
    actual: {
      decision: actual?.decision ?? 'invalid',
      reasonCode: actual?.reasonCode ?? 'invalid',
      ruleIds: Array.isArray(actual?.ruleIds) ? actual.ruleIds : [],
    },
  };
}

async function buildXdrSummary(root) {
  const modules = [];
  const total = { block: 0, alert: 0, record: 0 };
  let totalAlerts = 0;
  let validResponses = 0;
  let invalidResponses = 0;

  for (const moduleKey of MODULES) {
    const fixturePath = join(root, 'xdr', 'fixtures', moduleKey + '.json');
    const decidePath = join(root, 'xdr', moduleKey, 'decide.mjs');
    const fixture = safeJson(fixturePath);
    if (!fixture || fixture.schema !== 'aleph.xdr.fixture.v1'
        || fixture.moduleKey !== moduleKey || !Array.isArray(fixture.alerts)
        || !existsSync(decidePath)) {
      modules.push({ moduleKey, status: 'not_run', alertCount: 0, validResponses: 0, invalidResponses: 0,
        actions: { block: 0, alert: 0, record: 0 } });
      continue;
    }

    const actions = { block: 0, alert: 0, record: 0 };
    let moduleValid = 0;
    let moduleInvalid = 0;
    try {
      const loaded = await import(pathToFileURL(decidePath).href);
      if (typeof loaded.decide !== 'function') throw new Error('decide_unavailable');
      for (const alert of fixture.alerts) {
        try {
          const result = await loaded.decide(alert);
          const valid = isRecord(result)
            && ['block', 'alert', 'record'].includes(result.action)
            && typeof result.confidence === 'number'
            && Number.isFinite(result.confidence)
            && result.confidence >= 0 && result.confidence <= 1
            && typeof result.reason === 'string';
          if (!valid) {
            moduleInvalid += 1;
            continue;
          }
          moduleValid += 1;
          actions[result.action] += 1;
        } catch {
          moduleInvalid += 1;
        }
      }
      modules.push({
        moduleKey, status: moduleInvalid === 0 ? 'executed' : 'review',
        alertCount: fixture.alerts.length,
        validResponses: moduleValid,
        invalidResponses: moduleInvalid,
        actions,
      });
    } catch {
      moduleInvalid = fixture.alerts.length;
      modules.push({
        moduleKey, status: 'review', alertCount: fixture.alerts.length,
        validResponses: 0, invalidResponses: moduleInvalid, actions,
      });
    }
    totalAlerts += fixture.alerts.length;
    validResponses += moduleValid;
    invalidResponses += moduleInvalid;
    for (const action of Object.keys(total)) total[action] += actions[action];
  }

  return {
    source: 'synthetic_xdr_fixtures',
    status: modules.length === MODULES.length && modules.every(item => item.status === 'executed')
      ? 'executed' : 'review',
    modules,
    moduleCount: MODULES.length,
    totalAlerts,
    validResponses,
    invalidResponses,
    actions: total,
    note: '합성 XDR fixture 실행 결과입니다. 실제 Wazuh·운영 로그 분석이나 외부 심판 41종 공격 판정이 아닙니다.',
  };
}

export async function buildWarRoomReport({ rootDir = ROOT } = {}) {
  const root = rootDir;
  const rows = [];
  const publicData = safeJson(join(root, 'public', 'data.json'));
  const publicIndex = existsSync(join(root, 'public', 'index.html'))
    ? readFileSync(join(root, 'public', 'index.html'), 'utf8') : '';
  const publicSafe = isRecord(publicData) && Array.isArray(publicData.notes)
    && publicData.notes.length === 0
    && !/sb_(?:publishable|secret)_/u.test(publicIndex);
  rows.push(makeRow('01-02', '공개 앱 셸·공개 데이터 노출', 'repository_check',
    publicSafe ? 'pass' : 'review',
    publicSafe ? '공개 data.json의 메모 배열은 비어 있고 첫 화면 소스에서 Supabase 키 패턴을 찾지 못했습니다.'
      : '공개 데이터와 첫 화면의 공개 범위를 다시 확인해야 합니다.'));

  const authFiles = ['api/auth/login.js', 'api/auth/session.js', 'api/auth/refresh.js', 'api/auth/logout.js'];
  const authReady = authFiles.every(file => existsSync(join(root, file)));
  rows.push(makeRow('03-05', '서버 인증·세션 경로', 'repository_check',
    authReady ? 'present' : 'review',
    authReady ? '로그인·세션·갱신·로그아웃 API 파일이 존재합니다. 실제 인증 API 응답은 화면의 실측 표에서 별도로 확인합니다.'
      : '인증 API 파일 구성을 확인해야 합니다.'));

  const deviceReady = existsSync(join(root, 'api/device/register.js'))
    && existsSync(join(root, 'src/device-registration.mjs'));
  rows.push(makeRow('06', '기기 등록 게이트', 'repository_check',
    deviceReady ? 'present' : 'review',
    deviceReady ? '기기 등록 API와 토큰 해시 모듈이 존재합니다. 승인 상태는 로그인한 기기의 실제 API probe 결과로 확인합니다.'
      : '기기 등록 API 또는 토큰 해시 모듈이 없습니다.'));

  const fixture = {
    schema: 'aleph.decision.v1', requestId: uuid(), classId: 'warroom_fixture',
    projectId: 'vault_fixture', subjectId: 'synthetic_subject', deviceId: 'synthetic_device',
    service: 'notes', method: 'GET', path: '/notes/00000000-0000-4000-8000-000000000001',
    route: 'GET /notes/:id', queryLength: 0,
    querySha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    at: 'synthetic-contract-field', policyRevision: 1, deviceRegistered: true,
    stepUp: { verified: false, authAgeSeconds: null }, recentEvents: [],
    signals: { source: 'judge_fixture', region: 'local', network: 'usual', hour: 14 },
  };
  const unregistered = { ...fixture, requestId: uuid(), deviceRegistered: false };
  const anomalous = {
    ...fixture, requestId: uuid(),
    signals: { source: 'judge_fixture', region: 'foreign', network: 'first_seen', hour: 2 },
    recentEvents: [{ kind: 'synthetic_read', ageSeconds: 30, count: 20 }],
  };
  const { recentEvents: omittedEvents, ...missingBehavior } = { ...fixture, requestId: uuid() };
  const decisionChecks = await Promise.all([
    runDecisionProbe({ name: '등록 기기 정상 요청·최근 사건 없음', request: fixture,
      expectedDecision: 'allow', expectedReasonCode: 'approved' }),
    runDecisionProbe({ name: '미등록 기기 거부', request: unregistered,
      expectedDecision: 'deny', expectedReasonCode: 'device_not_registered' }),
    runDecisionProbe({ name: '복합 이상 신호 재확인', request: anomalous,
      expectedDecision: 'step_up', expectedReasonCode: 'step_up_required' }),
    runDecisionProbe({ name: '행동 사건 필드 누락 재확인', request: missingBehavior,
      expectedDecision: 'step_up', expectedReasonCode: 'step_up_required' }),
  ]);
  rows.push(makeRow('07', '학생 판정기·재확인 우선순위', 'synthetic_fixture',
    decisionChecks.every(item => item.status === 'pass') ? 'synthetic_pass' : 'fail',
    '정상·미등록·복합 이상·행동 사건 누락 4개 합성 요청을 판정했습니다. 실제 외부 심판 요청은 실행하지 않았습니다.'));

  const zoneRead = evaluateResourceZone({
    service: 'notices', method: 'GET', path: '/notices', route: 'GET /notices', queryLength: 0,
  });
  const zoneWrite = evaluateResourceZone({
    service: 'notices', method: 'POST', path: '/notices', route: 'POST /notices', queryLength: 0,
  });
  const resourceZoneChecks = {
    requestId: uuid(),
    checkedAt: now(),
    source: 'synthetic_policy_call',
    readAllowed: Boolean(zoneRead.allowed),
    writeDenied: !zoneWrite.allowed,
    readReasonCode: zoneRead.reasonCode ?? null,
    writeReasonCode: zoneWrite.reasonCode ?? null,
    status: zoneRead.allowed && !zoneWrite.allowed ? 'synthetic_pass' : 'fail',
  };
  rows.push(makeRow('08', '자료 구역 경계', 'synthetic_policy_call', resourceZoneChecks.status,
    '공지 읽기 정책과 공지 쓰기 거부 정책을 메모리 안에서 호출했습니다. 공개 HTTP 경로의 실측 검사는 아닙니다.'));

  const detectionEvents = Array.from({ length: 121 }, (_, index) => ({
    at: new Date(Date.UTC(2026, 0, 1) + index * 2000).toISOString(),
    method: 'GET', identity: { sub: 'synthetic_probe' },
  }));
  const detectionResult = detect(detectionEvents);
  const detection = {
    requestId: uuid(),
    checkedAt: now(),
    source: 'synthetic_events',
    eventCount: detectionEvents.length,
    windowSeconds: 600,
    threshold: 120,
    action: detectionResult?.action ?? 'unknown',
    reasonCode: detectionResult?.reasonCode ?? null,
    status: detectionResult?.action === 'propose_revocation'
      && detectionResult?.reasonCode === 'burst_read' ? 'synthetic_pass' : 'fail',
  };
  const revocation = {
    proposalCount: detection.status === 'synthetic_pass' ? 1 : 0,
    action: 'propose_revocation',
    executionStatus: 'not_executed',
    note: '탐지기는 회수 제안만 생성합니다. 운영 기기 회수 명령은 실행하지 않았습니다.',
  };
  rows.push(makeRow('09', '조회 폭주 탐지·회수 제안', 'synthetic_events', detection.status,
    '121건 합성 조회 사건에서 회수 제안 여부를 확인했습니다. 실제 기기 회수는 미실행입니다.'));

  let recovery;
  try {
    const snapshotPath = join(root, 'recovery', 'policy.snapshot.json');
    const hashPath = snapshotPath + '.sha256';
    const snapshotText = readFileSync(snapshotPath, 'utf8');
    const expectedHash = readFileSync(hashPath, 'utf8').trim();
    const verified = verifyPolicySnapshot(snapshotText, expectedHash);
    recovery = {
      status: 'hash_verified',
      policyVersion: verified.snapshot.policyVersion ?? null,
      snapshotStage: verified.snapshot.stage ?? null,
      sourceCommit: verified.snapshot.sourceCommit ?? null,
      snapshotSha256: verified.sha256,
      liveDatabaseExport: verified.snapshot.liveDatabaseExport === true,
      noteMigrationPresent: existsSync(join(root, 'supabase/migrations/20261218130000_stage10_note_recovery.sql')),
      restoreExecution: 'not_executed',
      note: '검증된 저장소 정책 스냅샷 버전입니다. 운영 Supabase DB 백업이나 실제 메모 복구를 뜻하지 않습니다.',
    };
  } catch {
    recovery = {
      status: 'not_configured', policyVersion: null, snapshotStage: null, sourceCommit: null,
      snapshotSha256: null, liveDatabaseExport: false, noteMigrationPresent: false,
      restoreExecution: 'not_executed',
      note: '정책 스냅샷 또는 SHA-256 검증 자료가 없어 복구 버전을 확인하지 못했습니다.',
    };
  }
  rows.push(makeRow('10', '복구 기준 버전·무결성', 'repository_snapshot',
    recovery.status === 'hash_verified' ? 'verified' : 'not_configured',
    recovery.note));

  const pwaReady = existsSync(join(root, 'public', 'manifest.webmanifest'))
    && existsSync(join(root, 'public', 'sw.js'))
    && existsSync(join(root, 'public', 'offline.html'));
  rows.push(makeRow('11', '설치형 앱 셸', 'repository_check',
    pwaReady ? 'present' : 'review',
    pwaReady ? 'manifest·service worker·오프라인 안내 파일이 존재합니다. 브라우저 설치·실제 승인 상태는 별도 실측이 필요합니다.'
      : 'PWA 앱 셸 파일 구성을 확인해야 합니다.'));

  const xdr = await buildXdrSummary(root);
  rows.push(makeRow('12', '통합 XDR 합성 fixture 실행', 'synthetic_xdr_fixtures',
    xdr.status === 'executed' ? 'synthetic_pass' : 'review',
    xdr.totalAlerts + '개 합성 경보를 6개 판정 모듈로 실행했으며 유효 응답 '
      + xdr.validResponses + '개, 형식 오류 ' + xdr.invalidResponses + '개입니다.'));

  const attackSuite = {
    targetCount: 41,
    executedCount: 0,
    notExecutedCount: 41,
    status: 'not_executed',
    note: '41종 외부 총공세 시험 입력과 실행 결과가 이 저장소에 없습니다. 심판 시험을 실행한 뒤 실제 증거로 갱신해야 합니다.',
  };

  return {
    schema: 'aleph.war-room.report.v2',
    generatedAt: now(),
    engineProvenance: {
      provider: 'ALEPH SDP 엔진',
      role: '요청·응답 계약 및 심판 접수 엔진 제공',
      studentImplementation: ['src/decider.mjs', 'src/detect.mjs', 'src/war-room.mjs'],
      contract: 'docs/DECIDER_REQUEST.md',
    },
    privacy: '메모 제목·본문, 이메일, 사용자 ID, 토큰, 쿠키, 비밀키는 보고서에 포함하지 않습니다.',
    ruleIds: [...RULE_IDS],
    decisionChecks,
    resourceZoneChecks,
    detection,
    revocation,
    recovery,
    xdr,
    attackSuite,
    rows,
    counts: rows.reduce((acc, item) => {
      acc[item.status] = (acc[item.status] || 0) + 1;
      return acc;
    }, {}),
    note: 'synthetic_pass는 저장소의 합성 입력을 사용한 로컬 규칙 실행 결과입니다. 실제 API 실측, 실제 회수·복구, 41종 외부 심판 통과를 의미하지 않습니다.',
  };
}
