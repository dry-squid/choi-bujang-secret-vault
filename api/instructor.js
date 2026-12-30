import { createApprovedStudentAccess } from '../src/approved-student-access.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu;

function instructorIds(env) {
  return new Set((typeof env.INSTRUCTOR_USER_IDS === 'string' ? env.INSTRUCTOR_USER_IDS : '')
    .split(',')
    .map(id => id.trim().toLowerCase())
    .filter(id => UUID.test(id)));
}

export function createInstructorHandler({
  accessResolver = createApprovedStudentAccess(),
  env = process.env,
} = {}) {
  return async function handler(request, response) {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('X-Resource-Zone', 'instructor');
    response.setHeader('X-Resource-Id', 'instructor:manage');

    if (request.method !== 'GET') {
      response.setHeader('Allow', 'GET');
      return response.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
    }

    const access = await accessResolver(request, response);
    if (!access.ok) return response.status(access.status).json({ error: access.error });

    if (!instructorIds(env).has(access.identity.userId.toLowerCase())) {
      return response.status(403).json({ error: 'INSTRUCTOR_ROLE_REQUIRED' });
    }

    return response.status(200).json({
      resourceId: 'instructor:manage',
      zone: 'instructor',
      authorized: true,
    });
  };
}

export default createInstructorHandler();
