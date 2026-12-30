const MODULE_KEYS = new Set([
  'brute-force', 'web-injection', 'known-cve', 'persistence', 'privilege', 'exfiltration',
]);
const IPV4 = /^(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/u;
const SECRET_VALUE = /((?:password|passwd|secret|token|apikey|api_key|authorization)\s*[:=]\s*)(?:"[^"]*"|'[^']*'|\S+)/giu;
const JWT = /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/gu;
const SUPABASE_KEY = /sb_(?:secret|publishable)_[A-Za-z0-9_-]+/gu;
const RULE_TTL_MS = 60 * 60 * 1000;

export function redactAlertText(value) {
  return String(value ?? '')
    .replace(SECRET_VALUE, '$1[REDACTED]')
    .replace(SUPABASE_KEY, '[REDACTED]')
    .replace(JWT, '[REDACTED]')
    .slice(0, 400);
}

export function readSafeAlerts(alerts) {
  if (!Array.isArray(alerts)) return [];
  return alerts.map(alert => {
    const ip = typeof alert?.data?.srcip === 'string' && IPV4.test(alert.data.srcip)
      ? alert.data.srcip : null;
    const user = typeof alert?.data?.srcuser === 'string'
      ? alert.data.srcuser.replace(/[^a-zA-Z0-9_.@-]/gu, '').slice(0, 80) : '';
    const level = Number(alert?.rule?.level ?? 0);
    return {
      alertId: typeof alert?.id === 'string' ? alert.id.slice(0, 100) : '',
      timestamp: typeof alert?.timestamp === 'string' ? alert.timestamp.slice(0, 40) : '',
      sourceIp: ip,
      sourceUser: user,
      ruleLevel: Number.isInteger(level) && level >= 0 && level <= 20 ? level : 0,
      description: redactAlertText(alert?.rule?.description),
    };
  });
}

export function buildDenyProposals(moduleKey, alerts, decisions, nowMs = Date.now()) {
  if (!MODULE_KEYS.has(moduleKey)) throw new TypeError('invalid_xdr_module');
  if (!Array.isArray(alerts) || !Array.isArray(decisions) || !Number.isFinite(nowMs)) {
    throw new TypeError('invalid_xdr_response_input');
  }

  const decisionsById = new Map(decisions.map(item => [item?.alertId, item]));
  const proposalsByIp = new Map();
  for (const alert of alerts) {
    const alertId = typeof alert?.id === 'string' ? alert.id : '';
    const decision = decisionsById.get(alertId);
    const srcip = typeof alert?.data?.srcip === 'string' ? alert.data.srcip.trim() : '';
    if (!alertId || !IPV4.test(srcip)
        || decision?.action !== 'block'
        || !Number.isFinite(decision.confidence)
        || decision.confidence < 0.85) continue;

    const proposal = {
      ruleId: 'xdr.' + moduleKey.replace(/-/gu, '_') + '.deny_proposal',
      alertId,
      sourceIp: srcip,
      confidence: decision.confidence,
      reason: redactAlertText(decision.reason),
      createdAt: new Date(nowMs).toISOString(),
      expiresAt: new Date(nowMs + RULE_TTL_MS).toISOString(),
      scope: 'fixture_only',
      enforcement: 'proposal_only',
    };
    const existing = proposalsByIp.get(srcip);
    if (!existing || proposal.confidence > existing.confidence) proposalsByIp.set(srcip, proposal);
  }
  return [...proposalsByIp.values()];
}

export const XDR_MODULE_KEYS = Object.freeze([...MODULE_KEYS]);
