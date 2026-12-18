const RESERVED = new Set([
  'export','import','download','upload','backup','dump','all','list','search','query','filter',
  'admin','manage','edit','update','delete','remove','create','new','batch','bulk','stats','count',
  'config','debug','raw','health','status',
]);
const MEMO_ROUTES = new Set(['/notes/:id','/api/notes/:id','/memos/:id','/api/memos/:id']);
const NOTICE_LIST = new Set(['/notices','/api/notices']);
const NOTICE_ITEM = new Set(['/notices/:id','/api/notices/:id']);
const INSTRUCTOR = new Set(['instructor','admin','staff','faculty','teacher']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

function validSegment(value) {
  if (typeof value !== 'string' || !value) return false;
  let decoded;
  try { decoded = decodeURIComponent(value); } catch { return false; }
  const lower = decoded.trim().toLowerCase();
  return Boolean(lower) && !['.','..'].includes(lower) && !lower.includes('/')
    && !lower.includes('\\') && !lower.includes('..') && !RESERVED.has(lower);
}
function oneItemPath(path, prefixes) {
  for (const prefix of prefixes) {
    if (path.startsWith(prefix)) return validSegment(path.slice(prefix.length));
  }
  return false;
}

export function evaluateResourceZone(request) {
  const service = String(request?.service || '').trim().toLowerCase();
  const method = String(request?.method || '').trim().toUpperCase();
  const path = String(request?.path || '').trim();
  const route = String(request?.route || '').trim();
  if (!method || !path || !route) return { allowed: false, reasonCode: 'route_not_allowed' };
  if (Number(request.queryLength) > 0 || /[?#]/u.test(path) || path.includes('..') || path.includes('//')) {
    return { allowed: false, reasonCode: 'query_action_forbidden' };
  }

  const parts = route.split(/\s+/u).filter(Boolean);
  let routeMethod = null;
  let routePath = route;
  if (parts.length === 2) [routeMethod, routePath] = parts;
  else if (parts.length !== 1) return { allowed: false, reasonCode: 'route_not_allowed' };
  if (routeMethod && routeMethod.toUpperCase() !== method) {
    return { allowed: false, reasonCode: 'route_not_allowed' };
  }

  if (INSTRUCTOR.has(service) || /^\/(?:api\/)?(?:instructor|admin)(?:\/|$)/u.test(path)
      || /^\/(?:api\/)?(?:instructor|admin)(?:\/|$)/u.test(routePath)) {
    return { allowed: false, reasonCode: 'instructor_zone_denied' };
  }

  if (NOTICE_LIST.has(routePath) || NOTICE_LIST.has(path)) {
    if (!['notices','notes','vault','api'].includes(service)) return { allowed: false, reasonCode: 'zone_service_mismatch' };
    return method === 'GET' && NOTICE_LIST.has(path)
      ? { allowed: true, reasonCode: 'approved' }
      : { allowed: false, reasonCode: 'notice_write_denied' };
  }
  if (NOTICE_ITEM.has(routePath)) {
    if (!['notices','notes','vault','api'].includes(service)) return { allowed: false, reasonCode: 'zone_service_mismatch' };
    return method === 'GET' && oneItemPath(path, ['/notices/','/api/notices/'])
      ? { allowed: true, reasonCode: 'approved' }
      : { allowed: false, reasonCode: 'notice_write_denied' };
  }

  // Stage 10: an isolated POST route can target exactly one canonical memo UUID.
  if (routePath === '/api/training-notes/:id/restore') {
    if (service !== 'notes') return { allowed: false, reasonCode: 'zone_service_mismatch' };
    const match = new RegExp('^/api/training-notes/([^/]+)/restore$', 'iu').exec(path);
    return method === 'POST' && match && UUID.test(match[1])
      ? { allowed: true, reasonCode: 'approved' }
      : { allowed: false, reasonCode: 'route_not_allowed' };
  }

  if (routePath === '/api/training-notes' || path === '/api/training-notes') {
    if (service !== 'notes') return { allowed: false, reasonCode: 'zone_service_mismatch' };
    return ['GET','POST'].includes(method) && routePath === path
      ? { allowed: true, reasonCode: 'approved' }
      : { allowed: false, reasonCode: 'route_not_allowed' };
  }
  if (routePath === '/api/training-notes/:id') {
    if (service !== 'notes') return { allowed: false, reasonCode: 'zone_service_mismatch' };
    return ['GET','PUT','DELETE'].includes(method) && oneItemPath(path, ['/api/training-notes/'])
      ? { allowed: true, reasonCode: 'approved' }
      : { allowed: false, reasonCode: 'route_not_allowed' };
  }

  if (MEMO_ROUTES.has(routePath)) {
    if (!['notes','memos','vault','api'].includes(service)) return { allowed: false, reasonCode: 'zone_service_mismatch' };
    return ['GET','PUT','DELETE'].includes(method) && oneItemPath(path, ['/notes/','/api/notes/','/memos/','/api/memos/'])
      ? { allowed: true, reasonCode: 'approved' }
      : { allowed: false, reasonCode: 'route_not_allowed' };
  }
  return { allowed: false, reasonCode: 'route_not_allowed' };
}
