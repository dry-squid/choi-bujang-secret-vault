import { createClient } from '@supabase/supabase-js';
import { createLoginVerifier } from '../src/verify-login.mjs';
import loginConfig from '../aleph.config.json' with { type: 'json' };

const VIRTUAL_NOTES = [
  ['과제', '실습용 가상 과제 기록'],
  ['포트폴리오', '실습용 가상 포트폴리오 기록'],
  ['아침 리추얼', '실습용 가상 리추얼 기록'],
  ['훈련 행정 자료', '실습용 가상 행정 기록'],
];
const IDENTITY_PROVIDER_ORIGIN = new URL(loginConfig.identityProvider.issuer).origin;

function isSupabaseUrl(value) {
  if (typeof value !== 'string' || value !== value.trim()) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password
      && url.pathname === '/' && !url.search && !url.hash;
  } catch {
    return false;
  }
}

export function createTrainingNotesHandler({
  clientFactory = createClient,
  env = process.env,
  loginVerifier,
} = {}) {
  let verifyLoginAuthorization = loginVerifier;
  return async function handler(request, response) {
    response.setHeader('Cache-Control', 'no-store');
    if (request.method !== 'GET') {
      return response.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
    }

    const authorization = request.headers?.authorization;
    if (typeof authorization !== 'string' || !authorization) {
      return response.status(401).json({ error: 'AUTHENTICATION_REQUIRED' });
    }

    const supabaseUrl = env.SUPABASE_URL;
    const secretKey = env.SUPABASE_SECRET_KEY;
    if (!isSupabaseUrl(supabaseUrl) || typeof secretKey !== 'string'
        || !secretKey.trim() || secretKey !== secretKey.trim()) {
      return response.status(503).json({ error: 'DATABASE_NOT_CONFIGURED' });
    }
    if (new URL(supabaseUrl).origin !== IDENTITY_PROVIDER_ORIGIN) {
      return response.status(503).json({ error: 'IDENTITY_PROVIDER_MISMATCH' });
    }

    if (!verifyLoginAuthorization) {
      try {
        verifyLoginAuthorization = createLoginVerifier({
          config: loginConfig,
          supabaseSecretKey: secretKey,
        });
      } catch {
        return response.status(503).json({ error: 'AUTH_VERIFIER_NOT_CONFIGURED' });
      }
    }

    let identity;
    try {
      identity = await verifyLoginAuthorization(authorization);
    } catch {
      return response.status(503).json({ error: 'AUTH_VERIFICATION_UNAVAILABLE' });
    }
    if (!identity) {
      return response.status(401).json({ error: 'AUTHENTICATION_REQUIRED' });
    }
    if (identity.kind !== 'student') {
      return response.status(403).json({ error: 'STUDENT_LOGIN_REQUIRED' });
    }

    let result;
    try {
      const supabase = clientFactory(supabaseUrl, secretKey, {
        auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
      });
      result = await supabase
        .from('training_notes')
        .select('title,content')
        .is('owner_id', null)
        .in('title', VIRTUAL_NOTES.map(([title]) => title));
    } catch {
      return response.status(502).json({ error: 'TRAINING_DATA_UNAVAILABLE' });
    }
    const { data, error } = result;
    if (error || !Array.isArray(data)) {
      return response.status(502).json({ error: 'TRAINING_DATA_UNAVAILABLE' });
    }

    const returnedByTitle = new Map(
      data
        .filter(note => note && VIRTUAL_NOTES.some(([title, content]) =>
          note.title === title && note.content === content))
        .map(note => [note.title, { title: note.title, content: note.content }]),
    );
    const notes = VIRTUAL_NOTES.map(([title]) => returnedByTitle.get(title));
    if (notes.some(note => !note)) {
      return response.status(503).json({ error: 'TRAINING_DATA_UNAVAILABLE' });
    }
    return response.status(200).json({ notes });
  };
}

export default createTrainingNotesHandler();
