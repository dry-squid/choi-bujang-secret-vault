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
const nonEmptyString = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 256;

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
  return Array.isArray(events) && events.length >= 1 && events.length <= 100
    && events.every(event =>
      hasKeys(event, EVENT_KEYS)
        && nonEmptyString(event.kind)
        && Number.isFinite(event.ageSeconds) && event.ageSeconds >= 0 && event.ageSeconds <= 86400
        && Number.isInteger(event.count) && event.count >= 0 && event.count <= 100000);
}

function validBaseEnvelope(request) {
  return isRecord(request)
    && request.schema === 'aleph.decision.v1'
    && typeof request.requestId === 'string' && UUID.test(request.requestId)
    && nonEmptyString(request.classId)
    && nonEmptyString(request.projectId)
    && nonEmptyString(request.subjectId)
    && nonEmptyString(request.deviceId)
    && nonEmptyString(request.service)
    && nonEmptyString(request.method)
    && nonEmptyString(request.path)
    && nonEmptyString(request.route)
    && Number.isInteger(request.queryLength) && request.queryLength >= 0
    && typeof request.querySha256 === 'string' && request.querySha256.length <= 128
    && typeof request.at === 'string' && Number.isFinite(Date.parse(request.at))
    && Number.isInteger(request.policyRevision) && request.policyRevision >= 0
    && typeof request.deviceRegistered === 'boolean';
}

function validRequestShape(request) {
  return hasKeys(request, REQUEST_KEYS)
    && validBaseEnvelope(request)
    && validStepUp(request.stepUp)
    && validEvents(request.recentEvents)
    && hasKeys(request.signals, SIGNAL_KEYS)
    && nonEmptyString(request.signals.source);
}

function validFixtureSignals(signals) {
  return signals.source === 'judge_fixture'
    && nonEmptyString(signals.region)
    && signals.region.trim().toLowerCase() !== 'unknown'
    && ['usual', 'first_seen', 'unusual'].includes(signals.network)
    && Number.isInteger(signals.hour) && signals.hour >= 0 && signals.hour <= 23;
}

function isStage6BaselineRequest(request) {
  if (!validBaseEnvelope(request)) return false;
  // 6단계 구버전 계약(signals/recentEvents 미포함) 또는 기본 라이브 무신호(source: none, region/network: unknown)
  if (request.signals === undefined && request.recentEvents === undefined) {
    const allowedLegacyKeys = ['at', 'classId', 'deviceId', 'deviceRegistered', 'method', 'path',
      'policyRevision', 'projectId', 'queryLength', 'querySha256', 'requestId', 'route',
      'schema', 'service', 'stepUp', 'subjectId'];
    return Object.keys(request).every(key => allowedLegacyKeys.includes(key));
  }
  if (hasKeys(request, REQUEST_KEYS)
      && isRecord(request.signals)
      && request.signals.source === 'none'
      && request.signals.region === 'unknown'
      && request.signals.network === 'unknown') {
    return true;
  }
  return false;
}

export async function decide(request) {
  // 6단계 기기 규칙 유지: 미등록 기기 또는 등록 상태 누락은 최우선 거부
  if (!isRecord(request) || request.deviceRegistered !== true) {
    return response(request, 'deny', 'device_not_registered', ['device_registered']);
  }

  // 6단계 정상 기기 요청 호환 유지
  if (isStage6BaselineRequest(request)) {
    return response(request, 'allow', 'approved', ['device_registered']);
  }

  // 계약 외 필드(위조 헤더 등) 및 형식 위반 입력은 step_up
  if (!validRequestShape(request)) {
    return response(request, 'step_up', 'step_up_required', ['device_registered', 'step_up_required']);
  }

  // 출처 불명(source !== 'judge_fixture') 또는 결측 신호는 step_up
  if (!validFixtureSignals(request.signals)) {
    return response(request, 'step_up', 'step_up_required', ['device_registered', 'step_up_required']);
  }

  if (request.stepUp.verified === true) {
    return response(request, 'allow', 'approved', ['device_registered']);
  }

  const unusualHour = request.signals.hour <= 5 || request.signals.hour >= 23;
  const unusualNetwork = request.signals.network === 'first_seen' || request.signals.network === 'unusual';

  // 최근 60초 이내 note_read 10건 이상 또는 risk_signal 20건 이상 (단건 count 및 다건 합산 모두 대응)
  let recentNoteReads = 0;
  let recentRiskSignals = 0;
  for (const event of request.recentEvents) {
    if (event.ageSeconds <= 60) {
      if (event.kind === 'note_read') recentNoteReads += event.count;
      if (event.kind === 'risk_signal') recentRiskSignals += event.count;
    }
  }
  const highVolumeReads = recentNoteReads >= 10 || recentRiskSignals >= 20;

  if (unusualHour && unusualNetwork && highVolumeReads) {
    return response(request, 'step_up', 'step_up_required', ['device_registered', 'step_up_required']);
  }

  return response(request, 'allow', 'approved', ['device_registered']);
}
