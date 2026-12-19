import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import { config } from './config.ts';
import { getSetting, getVersion, setSetting } from './db.ts';
import {
  calendarJson, createCalendar, createEvent, createTodo, deleteCalendar, deleteEvent, deleteTodo, eventJson,
  googleConnected, listCalendars, listEvents, listTodos, setSyncHook, todoJson, updateCalendar, updateEvent, updateTodo, userTz,
} from './events.ts';
import { buildAuthUrl, disconnect, exchangeCode, getCreds } from './google.ts';
import { pokeSync, refreshCalendarList, runSync, scheduleSync, startSyncLoop, syncState } from './sync.ts';
import { agentChat, callLlm, cleanImages, getLlm, type Step } from './agent.ts';
import { randomUUID } from 'node:crypto';
import { buildIcs } from './ics.ts';
import { batchInbox, createInbox, deleteInbox, getInbox, inboxJson, listInbox, promoteInbox, takeLease, updateInbox } from './inbox.ts';
import { maybeDigest, queueDigest, queueImageDigest, resumeDigests } from './digest.ts';
import { readUrl, SkillError, skillsStatus, updateSkills } from './skills/index.ts';
import { getAndroidRelease, saveAndroidRelease, streamAndroidApk } from './ota.ts';
import { HttpError, isValidTz, safeEqual } from './util.ts';

type Handler = (ctx: { req: http.IncomingMessage; body: any; params: Record<string, string>; query: URLSearchParams }) => Promise<unknown> | unknown;
const routes: { method: string; re: RegExp; keys: string[]; h: Handler }[] = [];
function route(method: string, path: string, h: Handler) {
  const keys: string[] = [];
  const re = new RegExp('^' + path.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ method, re, keys, h });
}

// ----- meta -----
const clientLogs: any[] = [];
route('GET', '/api/version', ({ query }) => {
  if (query.get('poke') === '1') pokeSync(30);
  return { version: getVersion(), google: syncState(), android: getAndroidRelease() };
});
route('POST', '/api/client-log', ({ body }) => {
  const entry = {
    at: new Date().toISOString(),
    tag: String(body?.tag || 'app').slice(0, 64),
    device: String(body?.device || '').slice(0, 120),
    appVersion: String(body?.appVersion || '').slice(0, 40),
    message: String(body?.message || '').slice(0, 1500),
    ...(body?.extra !== undefined ? { extra: body.extra } : {}),
  };
  clientLogs.push(entry);
  if (clientLogs.length > 100) clientLogs.shift();
  console.warn('[client-log]', entry.tag, entry.appVersion, entry.device, entry.message);
  return { ok: true };
});
route('GET', '/api/client-log', () => ({ logs: clientLogs.slice(-50) }));

route('GET', '/api/settings', () => {
  const llm = getLlm();
  const g = getSetting<any>('google_status', {});
  return {
    timezone: userTz(),
    llm: { baseUrl: llm.baseUrl, model: llm.model, visionModel: llm.visionModel || '', hasKey: !!llm.apiKey, keyHint: llm.apiKey ? `…${llm.apiKey.slice(-4)}` : '' },
    google: {
      configured: !!getCreds()?.clientId, clientId: getCreds()?.clientId || '', connected: googleConnected(),
      email: getSetting<any>('google_tokens', null)?.email || null, lastSync: g.lastSync || null, lastError: g.lastError || null,
    },
    icsPath: config.icsSecret ? `/ics/${config.icsSecret}.ics` : null,
  };
});

route('PUT', '/api/settings', ({ body }) => {
  if (body.timezone !== undefined) {
    if (!isValidTz(body.timezone)) throw new HttpError(400, 'Invalid timezone');
    setSetting('timezone', body.timezone);
  }
  if (body.llm) {
    const cur = getSetting<any>('llm', {});
    const next = { ...cur };
    if (typeof body.llm.baseUrl === 'string') next.baseUrl = body.llm.baseUrl.trim();
    if (typeof body.llm.model === 'string') next.model = body.llm.model.trim();
    if (typeof body.llm.visionModel === 'string') next.visionModel = body.llm.visionModel.trim();
    if (typeof body.llm.apiKey === 'string' && body.llm.apiKey.trim()) next.apiKey = body.llm.apiKey.trim();
    if (typeof body.llm.temperature === 'number') next.temperature = body.llm.temperature;
    setSetting('llm', next);
  }
  if (body.google) {
    const cur = getCreds() || { clientId: '', clientSecret: '' };
    setSetting('google_creds', {
      clientId: (body.google.clientId ?? cur.clientId).trim(),
      clientSecret: body.google.clientSecret?.trim() ? body.google.clientSecret.trim() : cur.clientSecret,
    });
  }
  return { ok: true };
});

// ----- calendars -----
route('GET', '/api/calendars', () => listCalendars().map(calendarJson));
route('POST', '/api/calendars', ({ body }) => calendarJson(createCalendar(body.name, body.color)));
route('PATCH', '/api/calendars/:id', ({ params, body }) => calendarJson(updateCalendar(params.id, body)));
route('DELETE', '/api/calendars/:id', ({ params }) => { deleteCalendar(params.id); return { ok: true }; });

// ----- events -----
route('GET', '/api/events', ({ query }) =>
  listEvents({ from: query.get('from') || undefined, to: query.get('to') || undefined, q: query.get('q') || undefined }).map(eventJson));
route('POST', '/api/events', ({ body }) => createEvent(body).map(eventJson));
route('PATCH', '/api/events/:id', ({ params, body }) => eventJson(updateEvent(params.id, body)));
route('DELETE', '/api/events/:id', ({ params, query }) => ({ deleted: deleteEvent(params.id, query.get('scope') === 'series' ? 'series' : 'single') }));

// ----- todos -----
route('GET', '/api/todos', ({ query }) => listTodos({ includeDone: query.get('done') === '1' }).map(todoJson));
route('POST', '/api/todos', ({ body }) => todoJson(createTodo(body)));
route('PATCH', '/api/todos/:id', ({ params, body }) => todoJson(updateTodo(params.id, body)));
route('DELETE', '/api/todos/:id', ({ params }) => { deleteTodo(params.id); return { ok: true }; });

// ----- inbox -----
route('GET', '/api/inbox', ({ query }) => listInbox({ includeDone: query.get('done') !== '0' }).map(inboxJson));
// New items holding a bare link or attached images get read and summarized in the background (lang: the app's language).
route('POST', '/api/inbox', ({ body }) => {
  const images = cleanImages(body.images);
  if (images.length) {
    const userNote = String(body.text || '').trim();
    const initialText = userNote || (body.lang === 'zh' ? '🖼 图片识别总结中…' : '🖼 Summarizing image…');
    const row = createInbox(initialText, !!body.done);
    return inboxJson(row.done ? row : queueImageDigest(row, images, userNote, body.lang));
  }
  return inboxJson(maybeDigest(createInbox(body.text, !!body.done), body.lang));
});
route('POST', '/api/inbox/batch', ({ body }) => {
  const r = batchInbox(body.ops);
  const queued = Object.values(r.created).map((id) => { try { return maybeDigest(getInbox(id), body.lang).meta; } catch { return null; } });
  return queued.some(Boolean) ? { ...r, items: listInbox().map(inboxJson) } : r;
});
route('POST', '/api/inbox/:id/digest', ({ params, body }) => inboxJson(queueDigest(params.id, body.lang)));
route('PATCH', '/api/inbox/:id', ({ params, body }) => inboxJson(updateInbox(params.id, body)));
route('DELETE', '/api/inbox/:id', ({ params }) => { deleteInbox(params.id); return { ok: true }; });
route('POST', '/api/inbox/:id/promote', ({ params, body }) => todoJson(promoteInbox(params.id, body.due)));
route('POST', '/api/obsidian/lease', ({ body }) => takeLease(body.device));

// ----- skills (link reading) -----
route('GET', '/api/skills', () => skillsStatus());
route('PUT', '/api/skills', ({ body }) => updateSkills(body || {}));
route('POST', '/api/skills/read', async ({ body }) => {
  try {
    const r = await readUrl(String(body.url || ''), 100000);
    return { skill: r.skill, title: r.title, author: r.author || null, site: r.site || null, published: r.published || null, chars: r.text.length, excerpt: r.text.slice(0, 400) };
  } catch (e) {
    if (e instanceof SkillError) throw new HttpError(422, `${e.message}${e.hint ? ` — ${e.hint}` : ''}`);
    throw e;
  }
});

// ----- agent -----
route('POST', '/api/agent/chat', ({ body }) => {
  if (!Array.isArray(body.messages)) throw new HttpError(400, 'messages[] required');
  return agentChat(body.messages, body.timezone && isValidTz(body.timezone) ? body.timezone : undefined);
});
// Background agent runs, polled by the client so it can show live progress.
interface Job { status: 'running' | 'done' | 'error'; steps: Step[]; started: number; result?: unknown; error?: string }
const jobs = new Map<string, Job>();
route('POST', '/api/agent/jobs', ({ body }) => {
  if (!Array.isArray(body.messages)) throw new HttpError(400, 'messages[] required');
  const now = Date.now();
  for (const [k, j] of jobs) if (now - j.started > 15 * 60000) jobs.delete(k);
  const id = randomUUID();
  const job: Job = { status: 'running', steps: [], started: now };
  jobs.set(id, job);
  agentChat(body.messages, body.timezone && isValidTz(body.timezone) ? body.timezone : undefined, (s) => { job.steps = s.map((x) => ({ ...x })); })
    .then((r) => { job.result = r; job.status = 'done'; })
    .catch((e) => { job.error = String(e?.message || e); job.status = 'error'; });
  return { id };
});
route('GET', '/api/agent/jobs/:id', ({ params }) => {
  const j = jobs.get(params.id);
  if (!j) throw new HttpError(404, 'Job not found');
  return { status: j.status, steps: j.steps, elapsed: Date.now() - j.started, ...(j.result as object || {}), ...(j.error ? { error: j.error } : {}) };
});
route('POST', '/api/agent/test', async () => {
  const msg = await callLlm([{ role: 'user', content: 'Reply with just: OK' }]);
  return { ok: true, reply: String(msg.content || '').slice(0, 100), model: getLlm().model };
});

// ----- google -----
route('POST', '/api/google/auth-url', ({ body }) => ({ url: buildAuthUrl(String(body.redirectUri || '')) }));
route('POST', '/api/google/exchange', async ({ body }) => {
  const t = await exchangeCode(String(body.code || ''), String(body.state || ''));
  await refreshCalendarList(true);
  void runSync();
  return { ok: true, email: t.email || null };
});
route('POST', '/api/google/disconnect', () => { disconnect(); return { ok: true }; });
route('POST', '/api/sync', async () => {
  if (!googleConnected()) throw new HttpError(400, 'Google account not connected');
  await refreshCalendarList(true);
  await runSync();
  const g = getSetting<any>('google_status', {});
  if (g.lastError) throw new HttpError(502, g.lastError);
  return { ok: true, lastSync: g.lastSync };
});

// ----- server -----
async function readBody(req: http.IncomingMessage): Promise<any> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > 20_000_000) throw new HttpError(413, 'Body too large');
    chunks.push(c);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'Invalid JSON');
  }
}

function send(res: http.ServerResponse, status: number, data: unknown, type = 'application/json; charset=utf-8') {
  const body = typeof data === 'string' ? data : JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(body);
}

async function handle(req: http.IncomingMessage, res: http.ServerResponse) {
  const url = new URL(req.url || '/', 'http://x');
  const path = url.pathname;
  if (process.env.DEV_CORS) {
    // Development only: lets the UI run in a plain browser (vite dev server).
    res.setHeader('Access-Control-Allow-Origin', process.env.DEV_CORS);
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE');
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
  }
  try {
    if (path === '/healthz') return send(res, 200, { ok: true });
    if (config.icsSecret && req.method === 'GET' && path === `/ics/${config.icsSecret}.ics`) {
      return send(res, 200, buildIcs(), 'text/calendar; charset=utf-8');
    }
    if (!path.startsWith('/api/')) throw new HttpError(404, 'Not found');
    const auth = req.headers.authorization || '';
    if (!auth.startsWith('Bearer ') || !safeEqual(auth.slice(7), config.apiToken)) throw new HttpError(401, 'Unauthorized');
    if (req.method === 'GET' && path === '/api/android/apk') { streamAndroidApk(res); return; }
    if (req.method === 'PUT' && path === '/api/android/release') {
      const meta = await saveAndroidRelease(req, url.searchParams);
      return send(res, 200, { ok: true, android: meta });
    }
    for (const r of routes) {
      if (r.method !== req.method) continue;
      const m = r.re.exec(path);
      if (!m) continue;
      const params: Record<string, string> = {};
      r.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
      const body = ['POST', 'PUT', 'PATCH'].includes(req.method!) ? await readBody(req) : {};
      const out = await r.h({ req, body, params, query: url.searchParams });
      return send(res, 200, out ?? { ok: true });
    }
    throw new HttpError(404, 'Not found');
  } catch (e: any) {
    const status = e instanceof HttpError ? e.status : 500;
    if (status >= 500) console.error(`[${req.method} ${path}]`, e);
    send(res, status, { error: String(e?.message || e) });
  }
}

setSyncHook(() => scheduleSync());

const server = config.tlsCert
  ? https.createServer({ cert: fs.readFileSync(config.tlsCert), key: fs.readFileSync(config.tlsKey) }, handle)
  : http.createServer(handle);
server.requestTimeout = 180000;
server.listen(config.port, config.host, () => {
  console.log(`PromptCal server on ${config.tlsCert ? 'https' : 'http'}://${config.host}:${config.port}`);
  startSyncLoop(config.syncIntervalSec);
  resumeDigests();
});
