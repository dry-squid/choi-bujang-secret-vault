import { createHash, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// All location, network, time, and event values below are synthetic local fixture data.
const request = (signals, recentEvents) => ({
  schema: 'aleph.decision.v1', requestId: randomUUID(), classId: 'class_fixture',
  projectId: 'project_fixture', subjectId: 'learner_fixture', deviceId: 'a'.repeat(16),
  service: 'notes', method: 'GET', path: '/notes/demo', route: 'GET /notes/:id',
  queryLength: 0, querySha256: createHash('sha256').update('').digest('hex'),
  at: new Date().toISOString(), policyRevision: 1, deviceRegistered: true,
  stepUp: { verified: false, authAgeSeconds: null }, recentEvents, signals,
});
const localSignals = (region, network, hour) => ({ source: 'judge_fixture', region, network, hour });
const read = (ageSeconds, count) => ({ kind: 'note_read', ageSeconds, count });

export function fixtureRequests() {
  const missingRegion = localSignals('local', 'usual', 14);
  delete missingRegion.region;
  const missingNetwork = localSignals('local', 'usual', 14);
  delete missingNetwork.network;
  const missingHour = localSignals('local', 'usual', 14);
  delete missingHour.hour;
  return {
    normal: request(localSignals('local', 'usual', 14), [read(30, 1)]),
    suspicious: request(localSignals('foreign', 'first_seen', 3), [read(30, 20)]),
    foreignOnly: request(localSignals('foreign', 'usual', 14), [read(30, 1)]),
    missingBehavior: request(localSignals('local', 'usual', 14), []),
    missingRegion: request(missingRegion, [read(30, 1)]),
    missingNetwork: request(missingNetwork, [read(30, 1)]),
    missingHour: request(missingHour, [read(30, 1)]),
    missingSignals: request(undefined, [read(30, 1)]),
    untrustedSource: request({ source: 'none', region: 'local', network: 'usual', hour: 14 }, [read(30, 1)]),
    spoofedHeader: { ...request(localSignals('local', 'usual', 14), [read(30, 1)]),
      'x-forwarded-for': '198.51.100.77' },
  };
}
const check = (input, output, ruleIds) => output && typeof output === 'object' && !Array.isArray(output)
  && Object.keys(output).sort().join(',') === 'decision,reasonCode,requestId,ruleIds,schema'
  && output.schema === 'aleph.decision.v1' && output.requestId === input.requestId
  && ['allow', 'deny', 'step_up'].includes(output.decision)
  && typeof output.reasonCode === 'string' && Array.isArray(output.ruleIds)
  && output.ruleIds.length > 0 && output.ruleIds.every(id => ruleIds.includes(id));

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { normal, suspicious } = fixtureRequests();
    const { decide, RULE_IDS } = await import('../src/decider.mjs');
    if (typeof decide !== 'function' || !Array.isArray(RULE_IDS)) {
      throw new Error('src/decider.mjs에서 decide 함수와 RULE_IDS를 내보내야 합니다.');
    }
    const ordinary = await decide(normal);
    const unusual = await decide(suspicious);
    if (!check(normal, ordinary, RULE_IDS) || !check(suspicious, unusual, RULE_IDS)) {
      throw new Error('판정기 응답 형식 또는 ruleIds가 맞지 않습니다.');
    }
    process.stdout.write(`정상 사건: ${ordinary.decision}/${ordinary.reasonCode}\n복합 이상 사건: ${unusual.decision}/${unusual.reasonCode}\n`);
    if (ordinary.decision !== 'allow' || unusual.decision !== 'step_up') {
      throw new Error('정상 사건은 allow, 복합 이상 사건은 step_up이어야 합니다.');
    }
  } catch (error) {
    process.stderr.write(`가상 사건 첫 오류: ${error.message}\n`);
    process.exitCode = 1;
  }
}
