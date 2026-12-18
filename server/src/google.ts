// Google OAuth (installed-app flow with PKCE + loopback redirect) and a thin Calendar API client.
import crypto from 'node:crypto';
import { db, getSetting, setSetting } from './db.ts';
import { HttpError, nowIso } from './util.ts';

const SCOPES = ['https://www.googleapis.com/auth/calendar', 'openid', 'email'];
// Overridable for tests only.
const API = process.env.GOOGLE_API_BASE || 'https://www.googleapis.com/calendar/v3';
const TOKEN_URL = process.env.GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token';

interface Tokens { access_token: string; refresh_token: string; expires_at: number; email?: string }

export interface GoogleCreds { clientId: string; clientSecret: string }
export const getCreds = (): GoogleCreds | null => getSetting<GoogleCreds | null>('google_creds', null);

const b64url = (b: Buffer) => b.toString('base64url');

export function buildAuthUrl(redirectUri: string): string {
  const creds = getCreds();
  if (!creds?.clientId) throw new HttpError(400, 'Google client ID/secret are not configured');
  if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(redirectUri)) throw new HttpError(400, 'redirectUri must be a loopback URL');
  const state = b64url(crypto.randomBytes(16));
  const verifier = b64url(crypto.randomBytes(48));
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  db.prepare('DELETE FROM oauth_states WHERE created_at < ?').run(new Date(Date.now() - 15 * 60000).toISOString());
  db.prepare('INSERT INTO oauth_states (state, verifier, redirect_uri, created_at) VALUES (?, ?, ?, ?)').run(state, verifier, redirectUri, nowIso());
  const q = new URLSearchParams({
    client_id: creds.clientId, redirect_uri: redirectUri, response_type: 'code', scope: SCOPES.join(' '),
    access_type: 'offline', prompt: 'consent', code_challenge: challenge, code_challenge_method: 'S256', state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

async function tokenRequest(params: Record<string, string>) {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
  });
  const body: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new HttpError(502, `Google token error: ${body.error_description || body.error || res.status}`);
  return body;
}

export async function exchangeCode(code: string, state: string): Promise<Tokens> {
  const creds = getCreds();
  if (!creds) throw new HttpError(400, 'Google is not configured');
  const st = db.prepare('SELECT * FROM oauth_states WHERE state = ?').get(state) as any;
  if (!st) throw new HttpError(400, 'Unknown or expired OAuth state');
  db.prepare('DELETE FROM oauth_states WHERE state = ?').run(state);
  const body = await tokenRequest({
    code, client_id: creds.clientId, client_secret: creds.clientSecret, redirect_uri: st.redirect_uri,
    grant_type: 'authorization_code', code_verifier: st.verifier,
  });
  if (!body.refresh_token) throw new HttpError(502, 'Google did not return a refresh token; remove the app at myaccount.google.com/permissions and retry');
  let email: string | undefined;
  if (body.id_token) {
    try {
      email = JSON.parse(Buffer.from(body.id_token.split('.')[1], 'base64url').toString()).email;
    } catch { /* ignore */ }
  }
  const tokens: Tokens = { access_token: body.access_token, refresh_token: body.refresh_token, expires_at: Date.now() + (body.expires_in - 60) * 1000, email };
  setSetting('google_tokens', tokens);
  return tokens;
}

let refreshing: Promise<string> | null = null;

async function accessToken(): Promise<string> {
  const t = getSetting<Tokens | null>('google_tokens', null);
  if (!t?.refresh_token) throw new HttpError(400, 'Google account not connected');
  if (t.access_token && Date.now() < t.expires_at) return t.access_token;
  if (refreshing) return refreshing;
  const creds = getCreds();
  if (!creds) throw new HttpError(400, 'Google is not configured');
  refreshing = (async () => {
    const body = await tokenRequest({ client_id: creds.clientId, client_secret: creds.clientSecret, refresh_token: t.refresh_token, grant_type: 'refresh_token' })
      .catch((e) => {
        if (/invalid_grant/i.test(String(e.message))) setSetting('google_status', { ...getSetting<any>('google_status', {}), lastError: 'Google authorization was revoked or expired; reconnect.' });
        throw e;
      });
    const next: Tokens = {
      ...t,
      access_token: body.access_token,
      refresh_token: body.refresh_token || t.refresh_token,
      expires_at: Date.now() + (body.expires_in - 60) * 1000,
    };
    setSetting('google_tokens', next);
    return next.access_token;
  })().finally(() => { refreshing = null; });
  return refreshing;
}

export class GoogleApiError extends Error {
  status: number;
  constructor(status: number, msg: string) { super(msg); this.status = status; }
}

export async function gapi(method: string, path: string, body?: unknown, query?: Record<string, string | undefined>): Promise<any> {
  const url = new URL(API + path);
  for (const [k, v] of Object.entries(query || {})) if (v !== undefined) url.searchParams.set(k, v);
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${await accessToken()}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 204) return null;
    const text = await res.text();
    if (res.ok) return text ? JSON.parse(text) : null;
    // Retry rate limiting / transient errors with backoff.
    if ((res.status === 429 || res.status >= 500 || (res.status === 403 && /rateLimit/i.test(text))) && attempt < 3) {
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
      continue;
    }
    let msg = text;
    try { msg = JSON.parse(text).error?.message || text; } catch { /* keep text */ }
    throw new GoogleApiError(res.status, `Google API ${method} ${path}: ${res.status} ${msg}`);
  }
}

export function disconnect() {
  setSetting('google_tokens', null);
  setSetting('google_status', null);
}
