import { randomUUID } from 'node:crypto';
import { hashDeviceToken, readDeviceToken } from '../src/device-registration.mjs';
import { createClient } from '@supabase/supabase-js';
import { createLoginVerifier } from '../src/verify-login.mjs';
import config from '../aleph.config.json' with { type: 'json' };
import { authRequest, clearSessionCookie, makeSession, openSession, readCookie, requireSameOrigin, setSessionCookie } from '../src/auth-session.mjs';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const MAX_TITLE_LENGTH = 200;
const MAX_BODY_LENGTH = 50000;
const VIRTUAL_NOTES = [
  ['과제', '실습용 가상 과제 기록'],
  ['포트폴리오', '실습용 가상 포트폴리오 기록'],
  ['아침 리추얼', '실습용 가상 리추얼 기록'],
  ['훈련 행정 자료', '실습용 가상 행정 기록'],
];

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

function isUuid(value) {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

function parseNoteInput(body, pathId) {
  if (!body || typeof body !== 'object' || Array.isArray(body)
      || Object.keys(body).some(key => !['id', 'title', 'body'].includes(key))) {
    return null;
  }
  if (typeof body.title !== 'string' || !body.title.trim()
      || body.title.trim().length > MAX_TITLE_LENGTH
      || typeof body.body !== 'string' || body.body.length > MAX_BODY_LENGTH) {
    return null;
  }
  if (pathId && body.id !== undefined && body.id !== pathId) return null;
  if (!pathId && body.id != null && !isUuid(body.id)) return null;
  return {
    id: pathId ?? body.id ?? randomUUID(),
    title: body.title.trim(),
    content: body.body,
  };
}

function toNote(row) {
  return { id: row.public_id, title: row.title, body: row.content };
}

async function getOwnedNotes(supabase, userId) {
  const load = () => supabase
    .from('training_notes')
    .select('public_id,title,content')
    .eq('owner_id', userId)
    .order('created_at', { ascending: true });

  const markerResult = await supabase
    .from('training_note_bootstrap')
    .select('owner_id')
    .eq('owner_id', userId)
    .maybeSingle();
  if (markerResult.error) return { data: null, error: markerResult.error };

  const { data, error } = await load();
  if (error || !Array.isArray(data)) return { data: null, error };
  if (markerResult.data) return { data, error: null };
  const markInitialized = () => supabase
    .from('training_note_bootstrap')
    .upsert({ owner_id: userId }, { onConflict: 'owner_id', ignoreDuplicates: true });
  if (data.length) {
    const result = await markInitialized();
    return result.error ? { data: null, error: result.error } : { data, error: null };
  }

  const templatesResult = await supabase
    .from('training_notes')
    .select('title,content')
    .is('owner_id', null)
    .in('title', VIRTUAL_NOTES.map(([title]) => title));
  if (templatesResult.error || !Array.isArray(templatesResult.data)) {
    return { data: null, error: templatesResult.error ?? new Error('invalid_templates') };
  }
  const availableTemplates = new Map(
    templatesResult.data
      .filter(note => VIRTUAL_NOTES.some(([title, content]) =>
        note.title === title && note.content === content))
      .map(note => [note.title, note.content]),
  );
  const copies = VIRTUAL_NOTES
    .filter(([title, content]) => availableTemplates.get(title) === content)
    .map(([title, content]) => ({ owner_id: userId, title, content }));
  if (copies.length) {
    const seedResult = await supabase
      .from('training_notes')
      .upsert(copies, { onConflict: 'owner_id,title', ignoreDuplicates: true });
    if (seedResult.error) return { data: null, error: seedResult.error };
  }
  const markerError = (await markInitialized()).error;
  if (markerError) return { data: null, error: markerError };
  return copies.length ? load() : { data: [], error: null };
}

export function createTrainingNotesHandler({
  clientFactory = createClient,
  env = process.env,
  loginVerifier,
} = {}) {
  let verifyLogin = loginVerifier;
  return async function handler(request, response) {
    response.setHeader('Cache-Control', 'no-store');
    const method = request.method;
    if (!['GET', 'POST', 'PUT', 'DELETE'].includes(method)) {
      return response.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
    }

    let cookieSession = openSession(readCookie(request), env);
    if (cookieSession && cookieSession.expires_at <= Math.floor(Date.now() / 1000) + 60) {
      try {
        const refreshed = await authRequest('token?grant_type=refresh_token',
          { refresh_token: cookieSession.refresh_token }, env);
        if (!refreshed.response.ok) {
          clearSessionCookie(response);
          return response.status(401).json({ error: 'SESSION_EXPIRED' });
        }
        cookieSession = makeSession(refreshed.data);
        setSessionCookie(response, cookieSession, env);
      } catch {
        return response.status(503).json({ error: 'AUTH_PROVIDER_UNAVAILABLE' });
      }
    }
    if (cookieSession && ['POST', 'PUT', 'DELETE'].includes(method) && !requireSameOrigin(request)) {
      return response.status(403).json({ error: 'ORIGIN_NOT_ALLOWED' });
    }
    const authorization = request.headers?.authorization
      ?? (cookieSession?.access_token ? `Bearer ${cookieSession.access_token}` : null);
    if (typeof authorization !== 'string' || !authorization) {
      return response.status(401).json({ error: 'AUTHENTICATION_REQUIRED' });
    }

    let identity;
    try {
      verifyLogin ??= createLoginVerifier({
        config,
        supabaseSecretKey: env.SUPABASE_SECRET_KEY,
      });
      identity = await verifyLogin(authorization);
    } catch {
      return response.status(503).json({ error: 'LOGIN_VERIFICATION_UNAVAILABLE' });
    }
    if (identity?.kind !== 'student' || !isUuid(identity.userId)) {
      return response.status(401).json({ error: 'INVALID_AUTHORIZATION' });
    }

    const rawId = request.query?.id;
    if (rawId !== undefined && !isUuid(rawId)) {
      return response.status(400).json({ error: 'INVALID_NOTE_ID' });
    }
    const id = rawId ?? null;
    if ((method === 'POST' && id) || (['PUT', 'DELETE'].includes(method) && !id)) {
      return response.status(400).json({ error: 'INVALID_NOTE_ID' });
    }

    const supabaseUrl = env.SUPABASE_URL;
    const secretKey = env.SUPABASE_SECRET_KEY;
    if (!isSupabaseUrl(supabaseUrl) || typeof secretKey !== 'string'
        || !secretKey.trim() || secretKey !== secretKey.trim()) {
      return response.status(503).json({ error: 'DATABASE_NOT_CONFIGURED' });
    }

    let supabase;
    try {
      // Use the server-only key after verifying the student token above.
      // This client bypasses RLS, so every student-data query must be scoped
      // to the verified identity.userId below.
      supabase = clientFactory(supabaseUrl, secretKey, {
        auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
      });
    } catch {
      return response.status(502).json({ error: 'TRAINING_DATA_UNAVAILABLE' });
    }

    try {
      const deviceToken = readDeviceToken(request);
      if (!deviceToken) {
        return response.status(403).json({ error: 'DEVICE_NOT_REGISTERED' });
      }
      const deviceResult = await supabase.from('device_registrations')
        .select('id,status')
        .eq('user_id', identity.userId)
        .eq('token_hash', hashDeviceToken(deviceToken))
        .maybeSingle();
      if (deviceResult.error) {
        return response.status(502).json({ error: 'DEVICE_STATUS_UNAVAILABLE' });
      }
      if (!deviceResult.data || deviceResult.data.status !== 'approved') {
        return response.status(403).json({
          error: deviceResult.data?.status === 'revoked'
            ? 'DEVICE_REVOKED'
            : 'DEVICE_NOT_APPROVED',
        });
      }

      if (method === 'GET' && !id) {
        const { data, error } = await getOwnedNotes(supabase, identity.userId);
        if (error || !Array.isArray(data)) {
          return response.status(502).json({ error: 'TRAINING_DATA_UNAVAILABLE' });
        }
        return response.status(200).json(data.map(toNote));
      }

      if (method === 'POST') {
        const note = parseNoteInput(request.body, null);
        if (!note) return response.status(400).json({ error: 'INVALID_NOTE' });
        const { data, error } = await supabase
          .from('training_notes')
          .insert({
            public_id: note.id,
            owner_id: identity.userId,
            title: note.title,
            content: note.content,
          })
          .select('public_id')
          .single();
        if (error) {
          return response.status(error.code === '23505' ? 409 : 502)
            .json({ error: error.code === '23505' ? 'NOTE_CONFLICT' : 'TRAINING_DATA_UNAVAILABLE' });
        }
        return response.status(201).json({ id: data.public_id });
      }

      if (method === 'GET') {
        const { data, error } = await supabase
          .from('training_notes')
          .select('public_id,title,content')
          .eq('public_id', id)
          .eq('owner_id', identity.userId)
          .maybeSingle();
        if (error) return response.status(502).json({ error: 'TRAINING_DATA_UNAVAILABLE' });
        if (!data) return response.status(404).json({ error: 'NOTE_NOT_FOUND' });
        return response.status(200).json(toNote(data));
      }

      if (method === 'PUT') {
        const note = parseNoteInput(request.body, id);
        if (!note) return response.status(400).json({ error: 'INVALID_NOTE' });
        const { data, error } = await supabase
          .from('training_notes')
          .update({ title: note.title, content: note.content })
          .eq('public_id', id)
          .eq('owner_id', identity.userId)
          .select('public_id,title,content')
          .maybeSingle();
        if (error) {
          return response.status(error.code === '23505' ? 409 : 502)
            .json({ error: error.code === '23505' ? 'NOTE_CONFLICT' : 'TRAINING_DATA_UNAVAILABLE' });
        }
        if (!data) return response.status(404).json({ error: 'NOTE_NOT_FOUND' });
        return response.status(200).json(toNote(data));
      }

      const { data, error } = await supabase
        .from('training_notes')
        .delete()
        .eq('public_id', id)
        .eq('owner_id', identity.userId)
        .select('public_id')
        .maybeSingle();
      if (error) return response.status(502).json({ error: 'TRAINING_DATA_UNAVAILABLE' });
      if (!data) return response.status(404).json({ error: 'NOTE_NOT_FOUND' });
      return response.status(200).json({ id: data.public_id });
    } catch {
      return response.status(502).json({ error: 'TRAINING_DATA_UNAVAILABLE' });
    }
  };
}

export default createTrainingNotesHandler();
