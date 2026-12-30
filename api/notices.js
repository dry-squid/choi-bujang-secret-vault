import { createApprovedStudentAccess } from '../src/approved-student-access.mjs';

export const CLASS_NOTICES = Object.freeze([
  Object.freeze({
    id: 'notice-01',
    resourceId: 'notice:notice-01',
    zone: 'notice',
    title: '자료실 구역 분리 안내',
    body: '개인 메모(memo:), 반 공지(notice:), 강사 관리(instructor:)는 서로 다른 자원 구역으로 구분됩니다.',
  }),
  Object.freeze({
    id: 'notice-02',
    resourceId: 'notice:notice-02',
    zone: 'notice',
    title: '공지 읽기 전용 정책',
    body: '반 공지 경로에서는 승인된 사용자의 조회(GET)만 허용됩니다. 쓰기 요청은 거부됩니다.',
  }),
]);

const NOTICE_ID = /^notice-[0-9]{2}$/u;

function getNoticeId(request) {
  const value = request.query?.id;
  if (value === undefined) return null;
  if (typeof value !== 'string') return '';
  return value.trim().toLowerCase();
}

export function createNoticesHandler({ accessResolver = createApprovedStudentAccess() } = {}) {
  return async function handler(request, response) {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('X-Resource-Zone', 'notice');

    const id = getNoticeId(request);
    response.setHeader('X-Resource-Id', id === null ? 'notice:collection' : 'notice:' + (id || 'unknown'));

    if (request.method !== 'GET') {
      response.setHeader('Allow', 'GET');
      return response.status(403).json({ error: 'NOTICE_WRITE_FORBIDDEN' });
    }

    const access = await accessResolver(request, response);
    if (!access.ok) return response.status(access.status).json({ error: access.error });

    if (id === null) return response.status(200).json(CLASS_NOTICES);
    if (!NOTICE_ID.test(id)) return response.status(400).json({ error: 'INVALID_NOTICE_ID' });

    const notice = CLASS_NOTICES.find(item => item.id === id);
    if (!notice) return response.status(404).json({ error: 'NOTICE_NOT_FOUND' });
    return response.status(200).json(notice);
  };
}

export default createNoticesHandler();
