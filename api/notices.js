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

export function createNoticesHandler({ accessResolver = createApprovedStudentAccess() } = {}) {
  return async function handler(request, response) {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('X-Resource-Zone', 'notice');
    response.setHeader('X-Resource-Id', 'notice:collection');

    if (request.method !== 'GET') {
      response.setHeader('Allow', 'GET');
      return response.status(403).json({ error: 'NOTICE_WRITE_FORBIDDEN' });
    }

    const access = await accessResolver(request, response);
    if (!access.ok) return response.status(access.status).json({ error: access.error });

    return response.status(200).json(CLASS_NOTICES);
  };
}

export default createNoticesHandler();
