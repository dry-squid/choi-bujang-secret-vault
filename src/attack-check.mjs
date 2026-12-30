import { decide, RULE_IDS } from './decider.mjs';
import { checkDecider } from '../scripts/decider-test.mjs';

const DECIDER_ATTACKS = {
  '등록 기기의 정상 요청': ['registered_device_normal_request', '등록된 가상 정상 요청은 allow/approved'],
  '등록 기기의 Stage 11 중립 신호 요청': ['registered_device_stage11_neutral_request', '등록된 기기의 중립 기준 요청은 allow/approved'],
  '미등록 기기의 가상 요청': ['unregistered_device_virtual_request', '가상 미등록 기기는 deny/device_not_registered'],
  '등록 상태 값이 없는 요청': ['missing_device_registration_request', '등록 상태 누락은 deny/device_not_registered'],
  '복합 이상 접속': ['composite_anomaly_fixture', '복합 이상 가상 사건은 step_up/step_up_required'],
  '지역만 다른 요청은 영구 차단하지 않음': ['region_only_fixture', '지역만 다른 가상 요청은 영구 deny하지 않음'],
  '행동 신호 누락': ['missing_behavior_fixture', '행동 신호 누락은 정상값으로 채우지 않고 step_up'],
  '지역 신호 누락': ['missing_region_fixture', '지역 신호 누락은 정상값으로 채우지 않고 step_up'],
  '네트워크 신호 누락': ['missing_network_fixture', '네트워크 신호 누락은 정상값으로 채우지 않고 step_up'],
  '시각 신호 누락': ['missing_hour_fixture', '시각 신호 누락은 정상값으로 채우지 않고 step_up'],
  '접속 신호 누락': ['missing_signals_fixture', '접속 신호 누락은 정상값으로 채우지 않고 step_up'],
  '출처가 불명확한 신호': ['untrusted_signal_source_fixture', '불명확한 신호 출처는 step_up'],
  '위조 클라이언트 헤더': ['spoofed_client_header_fixture', '계약 밖 헤더 포함 요청은 step_up; 헤더 값을 신뢰 신호로 승격하지 않음'],
};

function publicReadUrl(config) {
  if (typeof config.publicAppUrl !== 'string') return null;
  try {
    const base = new URL(config.publicAppUrl);
    const hostname = base.hostname.toLowerCase();
    const nonPublicHostname = !hostname || /^[0-9.]+$/u.test(hostname)
      || hostname.includes(':') || hostname.startsWith('[')
      || ['.localhost', '.local', '.internal', '.test', '.invalid', '.example']
        .some(suffix => hostname === suffix.slice(1) || hostname.endsWith(suffix));
    if (base.protocol !== 'https:' || base.username || base.password || nonPublicHostname) return null;
    return new URL('/api/training-notes', base);
  } catch {
    return null;
  }
}

async function observeAnonymousRead(config, attackId) {
  // Earlier-stage fixtures stay deterministic; the public HTTPS read probe is Stage 8+ only.
  if (config.step < 8) return 'not_run';
  const url = publicReadUrl(config);
  if (!url) return 'not_run';

  let response;
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: { accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
      alephEvidence: { caseId: attackId, requestKey: 'probe' },
    });
    return `HTTP ${response.status}`;
  } catch {
    return 'not_run';
  } finally {
    try {
      await response?.body?.cancel();
    } catch {
      // The response body is intentionally never read or recorded.
    }
  }
}

export async function runAttackChecks(config) {
  if (!Number.isInteger(config.step) || config.step < 3 || config.step > 12) {
    throw new Error('이 단계의 공격 점검을 src/attack-check.mjs에 구현해 주세요.');
  }

  const results = [];
  if (config.step >= 6) {
    const deciderResults = await checkDecider({ decide, ruleIds: RULE_IDS });
    for (const result of deciderResults) {
      const [attackId, expected] = DECIDER_ATTACKS[result.name]
        ?? ['unknown_decider_fixture', '가상 판정 결과를 확인'];
      results.push({
        attackId,
        expected,
        observed: `가상 판정 ${result.passed ? 'pass' : 'fail'} ${result.decision}/${result.reasonCode}`,
      });
    }
  }

  if (config.step >= 7) {
    results.push({
      attackId: 'live_reauthentication_block',
      expected: '동일 주체의 신뢰 가능한 로그인 완료 시각 계약이 준비된 경우에만 실측',
      observed: 'not_run',
    });
  }
  // The judge sandbox permits public HTTPS GET/HEAD only. Probe the public app anonymously.
  // Record only the response status; never read or retain a returned note body.
  if (config.step >= 3 && config.step !== 7) {
    results.push({
      attackId: 'anonymous_training_notes_read',
      expected: '공개 HTTPS 비로그인 GET은 HTTP 401로 거부되고 메모 본문을 반환하지 않음',
      observed: await observeAnonymousRead(config, 'anonymous_training_notes_read'),
    });
  }
  // A restore operation is a write request. It is deliberately not sent in the
  // restricted environment and must never be represented as a successful check.
  if (config.step >= 10) {
    results.push({
      attackId: 'anonymous_training_note_restore',
      expected: '복원 POST는 로그인 없이 거부되어야 하며, 격리 환경에서는 쓰기 요청을 보내지 않음',
      observed: 'not_run',
    });
  }

  return results;
}
