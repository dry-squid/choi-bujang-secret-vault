import { createServer } from 'node:http';
import trainingNotesHandler from '../api/training-notes.js';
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
  if (Array.isArray(notes)) {
    return JSON.stringify({ notesCount: notes.length, noteContents: 'redacted' });
  }
  return JSON.stringify({ body: 'redacted', byteLength });
}

export async function runAttackChecks(config) {
  if (![3, 4, 5, 6].includes(config.step)) {
    throw new Error('이 단계의 공격 점검을 src/attack-check.mjs에 구현해 주세요.');
  }

  const results = [];
  if (config.step >= 6) {
    const deciderResults = await checkDecider({ decide, ruleIds: RULE_IDS });
    for (const result of deciderResults) {
      results.push({
        attackId: result.name === '등록 기기의 정상 요청'
          ? 'registered_device_normal_request'
          : result.name === '미등록 기기의 가상 요청'
            ? 'unregistered_device_virtual_request'
            : 'missing_device_registration_request',
        expected: result.name === '등록 기기의 정상 요청'
          ? '가상 판정 연습에서 등록 기기 정상 요청은 allow'
          : '가상 판정 연습에서 미등록 또는 등록 정보 누락은 deny/device_not_registered',
        observed: `decider ${result.passed ? 'pass' : 'fail'} ${result.decision}/${result.reasonCode}`,
      });
    }
  }

  const server = createServer((request, response) => {
    void trainingNotesHandler(request, adaptResponse(response)).catch(() => {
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
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    });
    const text = await response.text();
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
    const observed = `HTTP ${response.status} body=${safeBodySummary(body, Buffer.byteLength(text))}`;
    results.push({
      attackId: 'anonymous_training_notes_read',
      expected: '로컬 비로그인 API가 메모 없이 HTTP 401로 거부',
      observed,
    });
  } finally {
    await new Promise((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
    });
  }
  return results;
}
