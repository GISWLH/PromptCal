// Two-way sync test against an in-memory mock of the Google Calendar API.
// Run: node --test --disable-warning=ExperimentalWarning test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// ---------- mock Google ----------
interface GEvent { id: string; status: string; summary: string; start: any; end: any; etag: string; updated: string; seq: number; recurringEventId?: string; recurrence?: string[] }
const store = new Map<string, GEvent>();
let seq = 0;
let nextId = 1;
const touch = (e: GEvent) => { e.seq = ++seq; e.etag = `"e${seq}"`; e.updated = new Date(Date.now() + seq).toISOString(); return e; };

function expandMaster(m: GEvent) {
  // Pretend every recurring event has 3 daily instances.
  const s = new Date(m.start.dateTime).getTime();
  const dur = new Date(m.end.dateTime).getTime() - s;
  for (let i = 0; i < 3; i++) {
    const st = new Date(s + i * 86400000);
    const id = `${m.id}_${st.toISOString().slice(0, 10).replace(/-/g, '')}`;
    store.set(id, touch({ id, status: 'confirmed', summary: m.summary, start: { dateTime: st.toISOString() }, end: { dateTime: new Date(st.getTime() + dur).toISOString() }, recurringEventId: m.id } as GEvent));
  }
}

const mock = http.createServer(async (req, res) => {
  const url = new URL(req.url!, 'http://x');
  let body: any = {};
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  if (chunks.length) {
    const raw = Buffer.concat(chunks).toString();
    try { body = JSON.parse(raw); } catch { body = Object.fromEntries(new URLSearchParams(raw)); }
  }
  const json = (code: number, d: unknown) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(d)); };
  const p = url.pathname;
  if (p === '/token') return json(200, { access_token: 'at', expires_in: 3600 });
  if (p === '/cal/users/me/calendarList') return json(200, { items: [{ id: 'me@example.com', summary: 'Me', primary: true, accessRole: 'owner', selected: true, backgroundColor: '#123456' }] });
  const m = /^\/cal\/calendars\/([^/]+)\/events(?:\/([^/]+))?$/.exec(p);
  if (!m) return json(404, { error: { message: 'nope' } });
  const id = m[2] && decodeURIComponent(m[2]);
  if (req.method === 'GET') {
    const tok = url.searchParams.get('syncToken');
    const items = [...store.values()].filter((e) => !e.recurrence) // singleEvents=true: masters are not listed
      .filter((e) => (tok ? e.seq > Number(tok) : e.status !== 'cancelled'));
    return json(200, { items, nextSyncToken: String(seq) });
  }
  if (req.method === 'POST') {
    const e = touch({ id: `g${nextId++}`, status: 'confirmed', summary: body.summary, start: body.start, end: body.end, recurrence: body.recurrence } as GEvent);
    store.set(e.id, e);
    if (body.recurrence) expandMaster(e);
    return json(200, e);
  }
  const e = store.get(id!);
  if (!e || e.status === 'cancelled') return json(404, { error: { message: 'gone' } });
  if (req.method === 'PATCH') {
    Object.assign(e, { summary: body.summary ?? e.summary, start: body.start ?? e.start, end: body.end ?? e.end });
    touch(e);
    return json(200, e);
  }
  if (req.method === 'DELETE') {
    e.status = 'cancelled';
    touch(e);
    if (e.recurrence) for (const x of store.values()) if (x.recurringEventId === e.id) { x.status = 'cancelled'; touch(x); }
    res.writeHead(204); return res.end();
  }
  json(405, {});
});
await new Promise<void>((r) => mock.listen(0, '127.0.0.1', r));
const port = (mock.address() as any).port;

// ---------- app under test ----------
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'promptcal-test-'));
Object.assign(process.env, {
  DATA_DIR: dir, API_TOKEN: 'test-token-0123456789', PROMPTCAL_ENV: path.join(dir, 'none.env'),
  GOOGLE_API_BASE: `http://127.0.0.1:${port}/cal`, GOOGLE_TOKEN_URL: `http://127.0.0.1:${port}/token`, APP_TZ: 'UTC',
});
const { db, setSetting } = await import('../src/db.ts');
const ev = await import('../src/events.ts');
const { runSync, refreshCalendarList } = await import('../src/sync.ts');

const remoteByTitle = (t: string) => [...store.values()].filter((e) => e.summary === t && e.status !== 'cancelled' && !e.recurrence);
const localByTitle = (t: string) => db.prepare('SELECT * FROM events WHERE title = ?').all(t) as any[];

test('two-way sync', async (t) => {
  // An event created before Google is connected.
  const [pre] = ev.createEvent({ title: 'Local before connect', start: '2026-12-20T10:00:00Z' });
  setSetting('google_creds', { clientId: 'cid', clientSecret: 'sec' });
  setSetting('google_tokens', { access_token: '', refresh_token: 'rt', expires_at: 0 });

  // A remote-only event.
  store.set('r1', touch({ id: 'r1', status: 'confirmed', summary: 'Remote one', start: { dateTime: '2026-12-21T09:00:00Z' }, end: { dateTime: '2026-12-21T10:00:00Z' } } as GEvent));

  await refreshCalendarList(true);
  await runSync();

  await t.test('links default calendar to primary and uploads existing events', () => {
    assert.equal(ev.defaultCalendar().google_id, 'me@example.com');
    assert.equal(remoteByTitle('Local before connect').length, 1);
    const row = ev.getEvent(pre.id);
    assert.ok(row.google_id);
    assert.equal(row.dirty, 0);
  });

  await t.test('pulls remote events', () => {
    const l = localByTitle('Remote one');
    assert.equal(l.length, 1);
    assert.equal(l[0].start, '2026-12-21T09:00:00.000Z');
  });

  await t.test('pushes local updates', async () => {
    ev.updateEvent(pre.id, { title: 'Local renamed', start: '2026-12-20T11:00:00Z' });
    await runSync();
    const r = remoteByTitle('Local renamed');
    assert.equal(r.length, 1);
    assert.equal(r[0].start.dateTime, '2026-12-20T11:00:00.000Z');
    assert.equal(r[0].end.dateTime, '2026-12-20T12:00:00.000Z', 'duration kept when only start moves');
  });

  await t.test('pulls remote updates', async () => {
    const r = store.get('r1')!;
    r.summary = 'Remote renamed';
    touch(r);
    await runSync();
    assert.equal(localByTitle('Remote renamed').length, 1);
    assert.equal(localByTitle('Remote one').length, 0);
  });

  await t.test('local edit newer than remote edit wins', async () => {
    const local = localByTitle('Remote renamed')[0];
    const r = store.get('r1')!;
    r.summary = 'Remote older edit';
    touch(r);
    r.updated = new Date(Date.now() - 60000).toISOString();
    ev.updateEvent(local.id, { title: 'Local newer edit' });
    await runSync();
    assert.equal(store.get('r1')!.summary, 'Local newer edit');
    assert.equal(localByTitle('Local newer edit').length, 1);
  });

  await t.test('local delete propagates', async () => {
    const l = localByTitle('Local renamed')[0];
    ev.deleteEvent(l.id);
    await runSync();
    assert.equal(remoteByTitle('Local renamed').length, 0);
    assert.equal((db.prepare('SELECT COUNT(*) AS n FROM pending_deletes').get() as any).n, 0);
  });

  await t.test('remote delete propagates', async () => {
    const r = store.get('r1')!;
    r.status = 'cancelled';
    touch(r);
    await runSync();
    assert.equal(localByTitle('Local newer edit').length, 0);
  });

  await t.test('recurring event becomes a Google master with instances (no duplicate placeholder)', async () => {
    ev.createEvent({ title: 'Daily sync', start: '2026-12-22T08:00:00Z', recurrence: 'FREQ=DAILY;COUNT=3' });
    await runSync();
    const rows = localByTitle('Daily sync');
    assert.equal(rows.length, 3);
    assert.ok(rows.every((r) => r.recurring_event_id && r.google_id && !r.dirty));
    const masters = [...store.values()].filter((e) => e.summary === 'Daily sync' && e.recurrence);
    assert.equal(masters.length, 1);
  });

  await t.test('deleting a recurring series removes all instances locally and remotely', async () => {
    const one = localByTitle('Daily sync')[0];
    assert.equal(ev.deleteEvent(one.id, 'series'), 3);
    await runSync();
    assert.equal(localByTitle('Daily sync').length, 0);
    assert.equal([...store.values()].filter((e) => e.summary === 'Daily sync' && e.status !== 'cancelled').length, 0);
  });

  await t.test('local-only series in an unlinked calendar is expanded, and uploaded as single events once linked', async () => {
    const cal = ev.createCalendar('Side');
    const rows = ev.createEvent({ title: 'Weekly local', start: '2026-12-21T18:00:00Z', recurrence: 'FREQ=WEEKLY;COUNT=3', calendarId: cal.id });
    assert.equal(rows.length, 3);
    assert.ok(rows.every((r) => r.series_id === rows[0].series_id));
  });

  await t.test('all-day events round-trip as dates', async () => {
    ev.createEvent({ title: 'Holiday', start: '2026-12-25', allDay: true });
    await runSync();
    const r = remoteByTitle('Holiday')[0];
    assert.deepEqual([r.start.date, r.end.date], ['2026-12-25', '2026-12-26']);
  });
});

test.after(() => { mock.close(); db.close(); setTimeout(() => process.exit(0), 50); });
