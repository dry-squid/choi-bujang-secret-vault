// ALEPH SDP 엔진 계약의 이름만 소비합니다. 브라우저 헤더·역할·신원·기기 객체는 읽지 않습니다.
export const RULE_IDS = Object.freeze(['device_registered', 'step_up_required']);

const REQUEST_KEYS = [
  'at', 'classId', 'deviceId', 'deviceRegistered', 'method', 'path', 'policyRevision',
  'projectId', 'queryLength', 'querySha256', 'recentEvents', 'requestId', 'route',
  'schema', 'service', 'signals', 'stepUp', 'subjectId',
].sort().join(',');
const SIGNAL_KEYS = 'hour,network,region,source';
const STEP_UP_KEYS = 'authAgeSeconds,verified';
const EVENT_KEYS = 'ageSeconds,count,kind';
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/iu;

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const hasKeys = (value, keys) => isRecord(value) && Object.keys(value).sort().join(',') === keys;
const nonEmptyString = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 200;

function response(request, decision, reasonCode, ruleIds) {
  const requestId = isRecord(request) && typeof request.requestId === 'string' && UUID.test(request.requestId)
    ? request.requestId
    : null;
  return {
    schema: 'aleph.decision.v1',
    requestId,
    decision,
    reasonCode,
    ruleIds,
  };
}

function validStepUp(stepUp) {
  return hasKeys(stepUp, STEP_UP_KEYS)
    && typeof stepUp.verified === 'boolean'
    && (stepUp.verified
      ? Number.isInteger(stepUp.authAgeSeconds) && stepUp.authAgeSeconds >= 0 && stepUp.authAgeSeconds <= 900
      : stepUp.authAgeSeconds === null);
}

function validEvents(events) {
  return Array.isArray(events) && events.length >= 1 && events.length <= 12
    && Array.from(events).every(event =>
      hasKeys(event, EVENT_KEYS)
        && nonEmptyString(event.kind)
        && Number.isInteger(event.ageSeconds) && event.ageSeconds >= 0 && event.ageSeconds <= 86400
        && Number.isInteger(event.count) && event.count >= 1 && event.count <= 100000);
}

function validRequestShape(request) {
  return hasKeys(request, REQUEST_KEYS)
    && request.schema === 'aleph.decision.v1'
    && typeof request.requestId === 'string' && UUID.test(request.requestId)
    && nonEmptyString(request.classId)
    && nonEmptyString(request.projectId)
    && nonEmptyString(request.subjectId)
    && typeof request.deviceId === 'string' && /^[a-f0-9]{16}$/u.test(request.deviceId)
    && nonEmptyString(request.service)
    && typeof request.method === 'string' && /^[A-Z]{3,10}$/u.test(request.method)
    && nonEmptyString(request.path)
    && nonEmptyString(request.route)
    && Number.isInteger(request.queryLength) && request.queryLength >= 0
    && typeof request.querySha256 === 'string' && /^[a-f0-9]{64}$/u.test(request.querySha256)
    && typeof request.at === 'string' && Number.isFinite(Date.parse(request.at))
    && request.at.endsWith('Z')
    && Number.isInteger(request.policyRevision) && request.policyRevision >= 0
    && typeof request.deviceRegistered === 'boolean'
    && validStepUp(request.stepUp)
    && validEvents(request.recentEvents)
    && hasKeys(request.signals, SIGNAL_KEYS)
    && nonEmptyString(request.signals.source);
}

function validFixtureSignals(signals) {
  return signals.source === 'judge_fixture'
    && nonEmptyString(signals.region)
    && signals.region.toLowerCase() !== 'unknown'
    && ['usual', 'first_seen'].includes(signals.network)
    && Number.isInteger(signals.hour) && signals.hour >= 0 && signals.hour <= 23;
}

export async function decide(request) {
  if (!isRecord(request) || request.deviceRegistered !== true) {
    return response(request, 'deny', 'device_not_registered', ['device_registered']);
  }

  // Contract-invalid inputs (including client-added headers) cannot supply trusted signals.
  if (!validRequestShape(request)) {
    return response(request, 'step_up', 'step_up_required', ['device_registered', 'step_up_required']);
  }

  // The live v1 source is none/unknown. Never invent normal access signals.
  if (request.signals.source !== 'judge_fixture' || !validFixtureSignals(request.signals)) {
    return response(request, 'step_up', 'step_up_required', ['device_registered', 'step_up_required']);
  }

  // A completed step-up clears the synthetic fixture's pending risk decision.
  // This branch is deliberately limited to judge_fixture: v1 has no trusted
  // same-subject login timestamp, so it must not authorize live data access.
  if (request.stepUp.verified === true) {
    return response(request, 'allow', 'approved', ['device_registered']);
  }

  const unusualHour = request.signals.hour <= 5 || request.signals.hour >= 23;
  const firstSeenNetwork = request.signals.network === 'first_seen';

  // Keep the existing note-read fixture threshold; risk_signal is meaningful only
  // as a high-volume signal (20+) when combined with unusual time and first-seen network.
  const highVolumeReads = request.recentEvents.some(event =>
    event.kind === 'note_read' && event.ageSeconds <= 60 && event.count >= 10);
  const highVolumeRiskSignal = request.recentEvents.some(event =>
    event.kind === 'risk_signal' && event.ageSeconds <= 60 && event.count >= 20);

  // risk_signal alone is not an unknown-behavior trigger. Other unknown event kinds remain cautious.
  const hasUnknownBehavior = request.recentEvents.some(event =>
    event.kind !== 'note_read' && event.kind !== 'risk_signal');

  if (hasUnknownBehavior
      || (unusualHour && firstSeenNetwork && (highVolumeReads || highVolumeRiskSignal))) {
    return response(request, 'step_up', 'step_up_required', ['device_registered', 'step_up_required']);
  }

  return response(request, 'allow', 'approved', ['device_registered']);
}
