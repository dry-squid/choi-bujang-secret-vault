import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { decide, RULE_IDS } from './decider.mjs';
import { detect } from './detect.mjs';
import { evaluateResourceZone } from './resource-zone-policy.mjs';

const ROOT = new URL('..', import.meta.url);
const uuid = () => randomUUID();
const row = (stage, name, status, detail) => ({ stage, name, status, detail, checkId: uuid() });

function safeJson(path, fallback = null) {
  try { return JSON.parse(readFileSync(path, 'utf8')); } catch { return fallback; }
}

export async function buildWarRoomReport({ rootDir = new URL(ROOT).pathname } = {}) {
  const root = rootDir;
  const rows = [];
  const publicData = safeJson(join(root, 'public', 'data.json'), null);
  const indexHtml = existsSync(join(root, 'public', 'index.html'))
    ? readFileSync(join(root, 'public', 'index.html'), 'utf8') : '';
  rows.push(row('01-02', '정적 자료·공개 키 노출 점검',
    publicData && Array.isArray(publicData.notes) && publicData.notes.length === 0
      && !/sb_(?:publishable|secret)_/u.test(indexHtml) ? 'pass' : 'review',
    '공개 data.json은 비어 있어야 하며 첫 화면에 Supabase 키가 없어야 합니다.'));

  const authFiles = ['api/auth/login.js', 'api/auth/session.js', 'api/auth/refresh.js', 'api/auth/logout.js'];
  const authReady = authFiles.every(file => existsSync(join(root, file)));
  rows.push(row('03-05', '서버 인증·세션 경로', authReady ? 'pass' : 'review',
    authReady ? '로그인·세션·갱신·로그아웃 API 파일 확인' : '인증 API 파일 구성을 확인해야 합니다.'));

  const deviceReady = existsSync(join(root, 'api/device/register.js'))
    && existsSync(join(root, 'src/device-registration.mjs'));
  rows.push(row('06', '기기 등록 게이트', deviceReady ? 'pass' : 'review',
    deviceReady ? '기기 등록 API와 판정 모듈이 존재합니다.' : '기기 등록 경로를 확인해야 합니다.'));

  const base = {
    schema: 'aleph.decision.v1', requestId: uuid(), classId: 'warroom', projectId: 'vault',
    subjectId: 'synthetic_probe', deviceId: 'synthetic_device', service: 'notes', method: 'GET',
    path: '/notes/probe', route: 'GET /notes/:id', queryLength: 0,
    querySha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    at: 'synthetic-contract-field', policyRevision: 1, deviceRegistered: true,
    stepUp: { verified: false, authAgeSeconds: null }, recentEvents: [],
    signals: { source: 'judge_fixture', region: 'local', network: 'usual', hour: 14 },
  };
  const normal = await decide(base);
  const anomaly = await decide({ ...base, requestId: uuid(),
    signals: { source: 'judge_fixture', region: 'foreign', network: 'first_seen', hour: 2 },
    recentEvents: [{ kind: 'synthetic', ageSeconds: 30, count: 20 }] });
  const stepUp = normal.decision === 'allow' && anomaly.decision === 'step_up';
  rows.push(row('07', '복합 이상 접속 추가 확인', stepUp ? 'pass' : 'fail',
    '정상=' + normal.decision + ', 복합 이상=' + anomaly.decision));

  const zoneBase = { service: 'notices', method: 'GET', path: '/notices', route: 'GET /notices', queryLength: 0 };
  const zoneRead = evaluateResourceZone(zoneBase);
  const zoneWrite = evaluateResourceZone({ ...zoneBase, method: 'POST', route: 'POST /notices' });
  const zoneReady = RULE_IDS.includes('resource_zone_policy') && zoneRead.allowed && !zoneWrite.allowed;
  rows.push(row('08', '자료 구역별 권한 분리', zoneReady ? 'pass' : 'fail',
    '공지 읽기=' + zoneRead.allowed + ', 공지 쓰기=' + zoneWrite.allowed));

  let detectionStatus = 'fail';
  let detectionDetail = '조회 폭주 탐지기가 예상 임계치를 충족하지 못했습니다.';
  try {
    const events = Array.from({ length: 121 }, (_, i) => ({
      at: new Date(Date.UTC(2026, 0, 1) + i * 2000).toISOString(),
      method: 'GET', identity: { sub: 'synthetic_probe' },
    }));
    const result = detect(events);
    if (result?.action === 'propose_revocation' && result?.reasonCode === 'burst_read') {
      detectionStatus = 'pass';
      detectionDetail = '121건 합성 조회에서 회수 제안이 생성되었습니다. 실제 기기 회수는 수행하지 않았습니다.';
    } else detectionDetail = '실제 결과=' + String(result?.action || 'unknown');
  } catch (error) { detectionDetail = error instanceof Error ? error.message : 'detection_error'; }
  rows.push(row('09', '조회 폭주 탐지', detectionStatus, detectionDetail));

  const recoveryReady = existsSync(join(root, 'recovery', 'policy.snapshot.json'))
    && existsSync(join(root, 'recovery', 'policy.snapshot.json.sha256'));
  rows.push(row('10', '정책 백업 무결성·복구 사본', recoveryReady ? 'ready' : 'not_configured',
    '복구는 별도 사본으로만 수행합니다. 운영 DB나 실시간 정책은 이 보고서에서 변경하지 않습니다.'));

  rows.push(row('11', '기기 승인 흐름', deviceReady ? 'implemented' : 'review',
    '서버 기기 등록 API 존재 여부만 확인했습니다. 운영 계정에 대한 승인·회수 작업은 실행하지 않았습니다.'));

  const modules = ['brute-force', 'web-injection', 'known-cve', 'persistence', 'privilege', 'exfiltration'];
  const xdrReady = modules.filter(key => existsSync(join(root, 'xdr', key, 'decide.mjs')));
  rows.push(row('12', 'XDR 6종 탐지 시나리오', xdrReady.length === 6 ? 'ready' : 'review',
    xdrReady.length + '/6 탐지 판정 모듈 확인'));

  const counts = rows.reduce((acc, item) => {
    acc[item.status] = (acc[item.status] || 0) + 1;
    return acc;
  }, {});
  return {
    schema: 'aleph.war-room.report.v1',
    generatedAt: new Date().toISOString(),
    privacy: '사용자 메모 본문·이메일·토큰·비밀키·개인 데이터는 보고서에 포함하지 않습니다.',
    rows, counts,
    note: 'pass는 이 저장소에서 수행한 제한된 합성 점검 결과입니다. 외부 심판 통과나 운영 환경 전체 보안을 의미하지 않습니다.',
  };
}
