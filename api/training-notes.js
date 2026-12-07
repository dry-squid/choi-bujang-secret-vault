import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { createLoginVerifier } from '../src/verify-login.mjs';
import loginConfig from '../aleph.config.json' with { type: 'json' };

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/iu;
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
    const { method } = request;
    const id = request.query?.id;
    const hasId = id !== undefined;
    if (!['GET', 'POST', 'PUT', 'DELETE'].includes(method)) {
      return response.status(405).json({ error: 'METHOD_NOT_ALLOWED' });
    }
    if (hasId && (typeof id !== 'string' || !UUID.test(id))) {
      return response.status(400).json({ error: 'INVALID_ID' });
    }
    if ((method === 'POST' && hasId) || (['PUT', 'DELETE'].includes(method) && !hasId)) {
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
    if (identity.kind !== 'student' || typeof identity.userId !== 'string') {
      return response.status(403).json({ error: 'STUDENT_LOGIN_REQUIRED' });
    }

    try {
      const supabase = clientFactory(supabaseUrl, secretKey, {
        auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
      });

      if (method === 'GET' && !hasId) {
        const { data, error } = await supabase
          .from('training_notes')
          .select('public_id,title,content')
          .eq('owner_id', identity.userId)
          .order('created_at', { ascending: false });
        if (error || !Array.isArray(data)) {
          return response.status(502).json({ error: 'TRAINING_DATA_UNAVAILABLE' });
        }
        return response.status(200).json(data.map(note => ({
          id: note.public_id,
          title: note.title,
          body: note.content,
        })));
      }

      if (method === 'POST') {
        const note = request.body;
        if (!note || typeof note !== 'object' || Array.isArray(note)
            || typeof note.title !== 'string' || !note.title.trim()
            || typeof note.body !== 'string') {
          return response.status(400).json({ error: 'INVALID_NOTE' });
        }
        const noteId = note.id === undefined ? randomUUID() : note.id;
        if (typeof noteId !== 'string' || !UUID.test(noteId)) {
          return response.status(400).json({ error: 'INVALID_ID' });
        }
        const { data, error } = await supabase
          .from('training_notes')
          .insert({
            public_id: noteId,
            owner_id: identity.userId,
            title: note.title.trim(),
            content: note.body,
          })
          .select('public_id')
          .single();
        if (error?.code === '23505') {
          return response.status(409).json({ error: 'NOTE_ID_ALREADY_EXISTS' });
        }
        if (error || !data?.public_id) {
          return response.status(502).json({ error: 'TRAINING_DATA_UNAVAILABLE' });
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
        return response.status(200).json({
          id: data.public_id,
          title: data.title,
          body: data.content,
        });
      }

      if (method === 'PUT') {
        const note = request.body;
        if (!note || typeof note !== 'object' || Array.isArray(note)
            || typeof note.title !== 'string' || !note.title.trim()
            || typeof note.body !== 'string') {
          return response.status(400).json({ error: 'INVALID_NOTE' });
        }
        const { data, error } = await supabase
          .from('training_notes')
          .update({ title: note.title.trim(), content: note.body })
          .eq('public_id', id)
          .eq('owner_id', identity.userId)
          .select('public_id,title,content')
          .maybeSingle();
        if (error) return response.status(502).json({ error: 'TRAINING_DATA_UNAVAILABLE' });
        if (!data) return response.status(404).json({ error: 'NOTE_NOT_FOUND' });
        return response.status(200).json({
          id: data.public_id,
          title: data.title,
          body: data.content,
        });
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
