import { createServer } from 'node:http';
import trainingNotesHandler from '../api/training-notes.js';
import restoreTrainingNotesHandler from '../api/training-notes-restore.js';
import { decide, RULE_IDS } from './decider.mjs';
import { checkDecider } from '../scripts/decider-test.mjs';

function adaptResponse(response) {
  return {
    setHeader: (name, value) => response.setHeader(name, value),
    status(code) {
      response.statusCode = code;
      return {
        json(body) {
          response.setHeader('Content-Type', 'application/json; charset=utf-8');
          response.end(JSON.stringify(body));
        },
        end() {
          response.end();
        },
      };
    },
  };
}

function safeBodySummary(body, byteLength) {
  if (body && typeof body === 'object' && !Array.isArray(body)
      && typeof body.error === 'string' && /^[A-Z0-9_]{1,80}$/u.test(body.error)
      && !Object.hasOwn(body, 'notes')) {
    return JSON.stringify({ error: body.error });
  }
  const notes = Array.isArray(body) ? body : body?.notes;
  if (Array.isArray(notes)) return JSON.stringify({ notesCount: notes.length, noteContents: 'redacted' });
  return JSON.stringify({ body: 'redacted', byteLength });
}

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
      results.push({ attackId, expected,
        observed: `가상 판정 ${result.passed ? 'pass' : 'fail'} ${result.decision}/${result.reasonCode}` });
    }
  }

  if (config.step >= 7) {
    results.push({
      attackId: 'live_reauthentication_block',
      expected: '동일 주체의 신뢰 가능한 로그인 완료 시각 계약이 준비된 경우에만 실측',
      observed: '미실행: 현재 판정 계약에 로그인 시각·주체 연결 정보가 없음; 토큰 원문 미기록',
    });
  }
  // Keep the historical Stage 7 bundle shape: no live API request was executed there.
  if (config.step === 7) return results;

  // Preserve the earlier-stage local anonymous API request and record only its response summary.
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    request.query = Object.fromEntries(url.searchParams);
    const handler = url.pathname === '/api/training-notes-restore'
      ? restoreTrainingNotesHandler
      : trainingNotesHandler;
    void handler(request, adaptResponse(response)).catch(() => {
      if (!response.headersSent) {
        response.statusCode = 500;
        response.setHeader('Content-Type', 'application/json; charset=utf-8');
        response.end(JSON.stringify({ error: 'LOCAL_CHECK_FAILED' }));
      }
    });
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.removeListener('error', reject);
      resolve();
    });
  });
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('로컬 자료 API 서버를 열지 못했습니다.');
    const response = await fetch(`http://127.0.0.1:${address.port}/api/training-notes`, {
      redirect: 'error', signal: AbortSignal.timeout(10000),
    });
    const text = await response.text();
    let body;
    try { body = JSON.parse(text); } catch { body = null; }
    results.push({ attackId: 'anonymous_training_notes_read',
      expected: '로컬 비로그인 API가 메모 없이 HTTP 401로 거부',
      observed: `HTTP ${response.status} body=${safeBodySummary(body, Buffer.byteLength(text))}` });
    if (config.step >= 10) {
      const restoreUrl = `http://127.0.0.1:${address.port}/api/training-notes-restore?id=11111111-1111-4111-8111-111111111111`;
      const restoreResponse = await fetch(restoreUrl, {
        method: 'POST',
        headers: { Origin: `https://127.0.0.1:${address.port}` },
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      });
      const restoreText = await restoreResponse.text();
      let restoreBody;
      try { restoreBody = JSON.parse(restoreText); } catch { restoreBody = null; }
      results.push({ attackId: 'anonymous_training_note_restore',
        expected: '복원 POST도 로그인 없이 HTTP 401로 거부하고 사본 조회·복원을 실행하지 않음',
        observed: `HTTP ${restoreResponse.status} body=${safeBodySummary(restoreBody, Buffer.byteLength(restoreText))}` });
    }
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
  return results;
}
