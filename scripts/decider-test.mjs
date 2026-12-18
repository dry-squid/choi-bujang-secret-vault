import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixtureRequests } from './fixture-7.mjs';

const RESPONSE_KEYS = 'decision,reasonCode,requestId,ruleIds,schema';
const validResponse = (request, response, ruleIds) => response && typeof response === 'object'
  && !Array.isArray(response) && Object.keys(response).sort().join(',') === RESPONSE_KEYS
  && response.schema === 'aleph.decision.v1' && response.requestId === request.requestId
  && ['allow', 'deny', 'step_up'].includes(response.decision)
  && typeof response.reasonCode === 'string' && /^[a-z][a-z0-9_]{0,63}$/u.test(response.reasonCode)
  && Array.isArray(response.ruleIds) && response.ruleIds.length > 0
  && response.ruleIds.every(id => ruleIds.includes(id));

export async function checkDecider({ decide, ruleIds }) {
  if (typeof decide !== 'function' || !Array.isArray(ruleIds)
      || !ruleIds.includes('device_registered') || !ruleIds.includes('step_up_required')) {
    throw new Error('device_registered와 step_up_required 규칙을 구현하고 RULE_IDS에 적어 주세요.');
  }
  const { normal, suspicious, foreignOnly, missingBehavior, missingRegion, missingNetwork,
    missingHour, missingSignals, untrustedSource, spoofedHeader } = fixtureRequests();
  const { recentEvents: _unusedEvents, ...approvedBaselineBase } = normal;
  const approvedBaseline = {
    ...approvedBaselineBase,
    recentEvents: [],
    signals: { source: 'none', region: 'unknown', network: 'unknown', hour: 14 },
  };
  const { recentEvents: _missingEvents, ...missingBehaviorRequest } = missingBehavior;
  const normalWithoutRecentEvents = { ...normal, requestId: randomUUID(), recentEvents: [] };
  const checks = [
    { name: '등록 기기의 정상 요청', request: normal, decision: 'allow', reasonCode: 'approved' },
    { name: '등록 기기의 정상 요청 · 최근 사건 없음', request: normalWithoutRecentEvents, decision: 'allow', reasonCode: 'approved' },
    { name: '등록 기기의 Stage 11 중립 신호 요청', request: approvedBaseline, decision: 'allow', reasonCode: 'approved' },
    { name: '미등록 기기의 가상 요청', request: { ...normal, requestId: randomUUID(), deviceRegistered: false }, decision: 'deny', reasonCode: 'device_not_registered' },
    { name: '등록 상태 값이 없는 요청', request: (() => { const { deviceRegistered, ...rest } = normal; return { ...rest, requestId: randomUUID() }; })(), decision: 'deny', reasonCode: 'device_not_registered' },
    { name: '복합 이상 접속', request: suspicious, decision: 'step_up', reasonCode: 'step_up_required' },
    { name: '지역만 다른 요청은 영구 차단하지 않음', request: foreignOnly, decision: 'allow', reasonCode: 'approved' },
    { name: '행동 사건 배열 누락', request: missingBehaviorRequest, decision: 'step_up', reasonCode: 'step_up_required' },
    { name: '지역 신호 누락', request: missingRegion, decision: 'step_up', reasonCode: 'step_up_required' },
    { name: '네트워크 신호 누락', request: missingNetwork, decision: 'step_up', reasonCode: 'step_up_required' },
    { name: '시각 신호 누락', request: missingHour, decision: 'step_up', reasonCode: 'step_up_required' },
    { name: '접속 신호 누락', request: missingSignals, decision: 'step_up', reasonCode: 'step_up_required' },
    { name: '출처가 불명확한 신호', request: untrustedSource, decision: 'step_up', reasonCode: 'step_up_required' },
    // An extra client header violates the strict request contract and must not become a signal.
    { name: '위조 클라이언트 헤더', request: spoofedHeader, decision: 'step_up', reasonCode: 'step_up_required' },
  ];
  const results = [];
  for (const item of checks) {
    const response = await decide(item.request);
    const passed = validResponse(item.request, response, ruleIds)
      && response.decision === item.decision && response.reasonCode === item.reasonCode;
    results.push({ name: item.name, passed, decision: response?.decision ?? 'invalid',
      reasonCode: response?.reasonCode ?? 'invalid' });
  }
  return results;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { decide, RULE_IDS } = await import('../src/decider.mjs');
    const results = await checkDecider({ decide, ruleIds: RULE_IDS });
    for (const item of results) process.stdout.write(`${item.passed ? '통과' : '확인 필요'} · ${item.name} · ${item.decision}/${item.reasonCode}\n`);
    process.stdout.write('이 명령은 가상 요청으로 연습하며 심판 통과 증거가 아닙니다.\n');
    if (results.some(item => !item.passed)) process.exitCode = 1;
  } catch (error) {
    process.stderr.write(`판정기 연습 첫 오류: ${error.message}\n`);
    process.exitCode = 1;
  }
}
