import { createApprovedStudentAccess } from '../../src/approved-student-access.mjs';
import { CLASS_NOTICES } from '../notices.js';

const NOTICE_ID = /^notice-[0-9]{2}$/u;

function getNoticeId(request) {
  if (typeof request.query?.id === 'string') return request.query.id.trim().toLowerCase();
  return '';
}

export function createNoticeByIdHandler({ accessResolver = createApprovedStudentAccess() } = {}) {
  return async function handler(request, response) {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('X-Resource-Zone', 'notice');

    const id = getNoticeId(request);
    response.setHeader('X-Resource-Id', 'notice:' + (id || 'unknown'));

    if (request.method !== 'GET') {
      response.setHeader('Allow', 'GET');
      return response.status(403).json({ error: 'NOTICE_WRITE_FORBIDDEN' });
    }

    const access = await accessResolver(request, response);
    if (!access.ok) return response.status(access.status).json({ error: access.error });
    if (!NOTICE_ID.test(id)) return response.status(400).json({ error: 'INVALID_NOTICE_ID' });

    const notice = CLASS_NOTICES.find(item => item.id === id);
    if (!notice) return response.status(404).json({ error: 'NOTICE_NOT_FOUND' });
    return response.status(200).json(notice);
  };
}

export default createNoticeByIdHandler();
