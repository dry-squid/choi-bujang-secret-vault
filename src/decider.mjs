// ALEPH SDP 엔진 계약의 이름만 소비합니다. 브라우저 헤더·역할·신원·기기 객체는 읽지 않습니다.
import { evaluateResourceZone } from './resource-zone-policy.mjs';

export const RULE_IDS = Object.freeze(['device_registered', 'step_up_required', 'resource_zone_policy']);

const REQUEST_KEYS = [
  'at', 'classId', 'deviceId', 'deviceRegistered', 'method', 'path', 'policyRevision',
  'projectId', 'queryLength', 'querySha256', 'recentEvents', 'requestId', 'route',
  'schema', 'service', 'signals', 'stepUp', 'subjectId',
].sort().join(',');
const STAGE11_BASELINE_KEYS = REQUEST_KEYS.split(',').filter(key => key !== 'recentEvents').join(',');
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
  return { schema: 'aleph.decision.v1', requestId, decision, reasonCode, ruleIds };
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
    // 'at' is retained as a contract field, but never parsed or used for time decisions.
    && typeof request.at === 'string'
    && Number.isInteger(request.policyRevision) && request.policyRevision >= 0
    && typeof request.deviceRegistered === 'boolean';
}

// Stage 11: a registered device with no behavioral telemetry uses the
// server-provided neutral signal envelope. Do not confuse it with missing or
// untrusted Stage 7 fixture signals, which still require step-up.
function isStage11ApprovedDeviceBaselineRequest(request) {
  const hasBaselineKeys = hasKeys(request, STAGE11_BASELINE_KEYS)
    || (hasKeys(request, REQUEST_KEYS)
      && (request.recentEvents == null
        || (Array.isArray(request.recentEvents) && request.recentEvents.length === 0)));
  return hasBaselineKeys
    && validBaseEnvelope(request)
    && validStepUp(request.stepUp)
    && hasKeys(request.signals, SIGNAL_KEYS)
    && request.signals.source === 'none'
    && request.signals.region === 'unknown'
    && request.signals.network === 'unknown'
    // The explicit neutral source may have no usable hour telemetry.
    // Stage 7 judge_fixture requests still require a valid hour in validFixtureSignals().
    && (request.signals.hour === null
      || (Number.isInteger(request.signals.hour)
        && request.signals.hour >= 0 && request.signals.hour <= 23));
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
    && signals.region.toLowerCase() !== 'unknown'
    && ['usual', 'first_seen'].includes(signals.network)
    && Number.isInteger(signals.hour) && signals.hour >= 0 && signals.hour <= 23;
}

function isStage6BaselineRequest(request) {
  if (!validBaseEnvelope(request)) return false;
  if (request.signals == null && request.recentEvents == null) {
    const allowedLegacyKeys = ['at', 'classId', 'deviceId', 'deviceRegistered', 'method', 'path',
      'policyRevision', 'projectId', 'queryLength', 'querySha256', 'requestId', 'route',
      'schema', 'service', 'stepUp', 'subjectId'];
    return Object.keys(request).every(key => allowedLegacyKeys.includes(key));
  }
  return hasKeys(request, REQUEST_KEYS)
    && isRecord(request.signals)
    && request.signals.source === 'none'
    && request.signals.region === 'unknown'
    && request.signals.network === 'unknown';
}

export async function decide(request) {
  // Preserve the Stage 6 device-registration priority.
  if (!isRecord(request) || request.deviceRegistered !== true) {
    return response(request, 'deny', 'device_not_registered', ['device_registered']);
  }

  // Stage 8: enforce resource-zone boundaries before legacy Stage 6 compatibility.
  // This prevents a legacy-shaped request from bypassing route isolation.
  if (validBaseEnvelope(request)) {
    const zone = evaluateResourceZone(request);
    if (!zone.allowed) {
      return response(request, 'deny', zone.reasonCode, ['resource_zone_policy']);
    }
  }

  // Preserve Stage 6 baseline compatibility without using request.at as a time source.
  if (isStage6BaselineRequest(request)) {
    return response(request, 'allow', 'approved', ['device_registered', 'resource_zone_policy']);
  }

  // Stage 11 approved-device baseline: neutral server signals with no
  // behavioral-event payload are allowed; Stage 7 judge_fixture gaps remain step_up.
  if (isStage11ApprovedDeviceBaselineRequest(request)) {
    return response(request, 'allow', 'approved', ['device_registered', 'resource_zone_policy']);
  }

  // Invalid or untrusted Stage 7 input cannot be converted into normal signals.
  if (!validRequestShape(request) || !validFixtureSignals(request.signals)) {
    return response(request, 'step_up', 'step_up_required', ['device_registered', 'step_up_required']);
  }

  // A valid, verified step-up takes precedence over behavioral step-up rules.
  if (request.stepUp.verified === true) {
    return response(request, 'allow', 'approved', ['device_registered', 'resource_zone_policy']);
  }

  const unusualHour = request.signals.hour <= 5 || request.signals.hour >= 23;
  const firstSeenNetwork = request.signals.network === 'first_seen';
  const highVolumeReads = request.recentEvents.some(event =>
    event.ageSeconds <= 60 && event.count >= 10);

  if (unusualHour && firstSeenNetwork && highVolumeReads) {
    return response(request, 'step_up', 'step_up_required', ['device_registered', 'resource_zone_policy', 'step_up_required']);
  }

  return response(request, 'allow', 'approved', ['device_registered', 'resource_zone_policy']);
}
