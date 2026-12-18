// Two-way Google Calendar sync.
// Pull: incremental via syncToken (singleEvents=true so instances are concrete rows).
// Push: rows with dirty=1 are inserted/patched; pending_deletes are deleted remotely.
// Conflicts: when a row is dirty locally and also changed remotely, the newer timestamp wins.
import { db, getSetting, setSetting, bumpVersion } from './db.ts';
import { type CalendarRow, type EventRow, googleConnected, listCalendars, userTz } from './events.ts';
import { gapi, GoogleApiError } from './google.ts';
import { nowIso, uid } from './util.ts';

let running: Promise<void> | null = null;
let rerun = false;
let debounce: NodeJS.Timeout | null = null;

export function scheduleSync(delayMs = 2000) {
  if (!googleConnected()) return;
  if (debounce) clearTimeout(debounce);
  debounce = setTimeout(() => { debounce = null; void runSync(); }, delayMs);
}

export function runSync(): Promise<void> {
  if (running) { rerun = true; return running; }
  running = (async () => {
    try {
      do {
        rerun = false;
        await syncOnce();
      } while (rerun);
    } finally {
      running = null;
    }
  })();
  return running;
}

function setStatus(p: Record<string, unknown>) {
  setSetting('google_status', { ...getSetting<any>('google_status', {}), ...p });
}

async function syncOnce() {
  if (!googleConnected()) return;
  const started = nowIso();
  try {
    await refreshCalendarList();
    const cals = listCalendars().filter((c) => c.google_id && c.sync_enabled);
    let changes = 0;
    for (const c of cals) changes += await pullCalendar(c);
    const pushed = await push();
    for (const c of cals) if (pushed.has(c.id)) changes += await pullCalendar(getCal(c.id));
    setStatus({ lastSync: started, lastError: null });
    if (changes || pushed.size) bumpVersion();
  } catch (e: any) {
    console.error('[sync]', e?.message || e);
    setStatus({ lastError: String(e?.message || e), lastAttempt: started });
  }
}

const getCal = (id: string) => db.prepare('SELECT * FROM calendars WHERE id = ?').get(id) as unknown as CalendarRow;

let lastListRefresh = 0;
export async function refreshCalendarList(force = false) {
  if (!force && Date.now() - lastListRefresh < 10 * 60000) return;
  lastListRefresh = Date.now();
  const items: any[] = [];
  let pageToken: string | undefined;
  do {
    const r = await gapi('GET', '/users/me/calendarList', undefined, { pageToken, maxResults: '250' });
    items.push(...(r.items || []));
    pageToken = r.nextPageToken;
  } while (pageToken);

  const t = nowIso();
  const primary = items.find((i) => i.primary);
  // On first connection link the local default calendar to the Google primary calendar,
  // and queue all its existing events for upload.
  const def = db.prepare('SELECT * FROM calendars WHERE is_default = 1').get() as unknown as CalendarRow;
  if (primary && !def.google_id && !db.prepare('SELECT 1 FROM calendars WHERE google_id = ?').get(primary.id)) {
    db.prepare('UPDATE calendars SET google_id = ?, sync_token = NULL, updated_at = ? WHERE id = ?').run(primary.id, t, def.id);
    db.prepare('UPDATE events SET dirty = 1 WHERE calendar_id = ? AND google_id IS NULL').run(def.id);
  }
  for (const it of items) {
    const ro = !['owner', 'writer'].includes(it.accessRole) ? 1 : 0;
    const existing = db.prepare('SELECT * FROM calendars WHERE google_id = ?').get(it.id) as CalendarRow | undefined;
    if (existing) {
      db.prepare('UPDATE calendars SET readonly = ?, updated_at = ? WHERE id = ?').run(ro, t, existing.id);
    } else {
      db.prepare(`INSERT INTO calendars (id, name, color, visible, google_id, readonly, sync_enabled, created_at, updated_at)
        VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?)`).run(
        uid(), it.summaryOverride || it.summary || it.id, it.backgroundColor || '#4f7cff', it.id, ro, it.selected ? 1 : 0, t, t,
      );
    }
  }
}

function remoteToLocal(r: any) {
  const allDay = !!r.start?.date;
  return {
    title: r.summary || '(untitled)',
    description: r.description || '',
    location: r.location || '',
    start: allDay ? r.start.date : new Date(r.start.dateTime).toISOString(),
    end: allDay ? r.end.date : new Date(r.end.dateTime).toISOString(),
    all_day: allDay ? 1 : 0,
    recurring_event_id: r.recurringEventId || null,
    etag: r.etag || null,
    remote_updated: r.updated || null,
  };
}

async function pullCalendar(cal: CalendarRow): Promise<number> {
  let syncToken = cal.sync_token;
  const full = !syncToken;
  const seen = new Set<string>();
  let changes = 0;
  let pageToken: string | undefined;
  let nextSyncToken: string | undefined;
  const items: any[] = [];
  try {
    do {
      const r = await gapi('GET', `/calendars/${encodeURIComponent(cal.google_id!)}/events`, undefined, {
        singleEvents: 'true', showDeleted: full ? undefined : 'true', maxResults: '2500', pageToken,
        syncToken: syncToken || undefined,
        timeMin: full ? new Date(Date.now() - 365 * 86400000).toISOString() : undefined,
      });
      items.push(...(r.items || []));
      pageToken = r.nextPageToken;
      nextSyncToken = r.nextSyncToken;
    } while (pageToken);
  } catch (e) {
    if (e instanceof GoogleApiError && e.status === 410) {
      db.prepare('UPDATE calendars SET sync_token = NULL WHERE id = ?').run(cal.id);
      return pullCalendar({ ...cal, sync_token: null });
    }
    throw e;
  }

  const t = nowIso();
  db.exec('BEGIN');
  try {
    for (const r of items) {
      seen.add(r.id);
      const local = db.prepare('SELECT * FROM events WHERE calendar_id = ? AND google_id = ?').get(cal.id, r.id) as EventRow | undefined;
      if (r.status === 'cancelled') {
        if (local) { db.prepare('DELETE FROM events WHERE id = ?').run(local.id); changes++; }
        continue;
      }
      if (!r.start) continue;
      const m = remoteToLocal(r);
      if (local) {
        if (local.etag && local.etag === m.etag) continue;
        // Local edits newer than the remote change win; push will overwrite remote.
        if (local.dirty && m.remote_updated && local.updated_at > m.remote_updated) continue;
        db.prepare(`UPDATE events SET title = ?, description = ?, location = ?, start = ?, end = ?, all_day = ?, recurring_event_id = ?,
          etag = ?, remote_updated = ?, dirty = 0, updated_at = ? WHERE id = ?`).run(
          m.title, m.description, m.location, m.start, m.end, m.all_day, m.recurring_event_id, m.etag, m.remote_updated, t, local.id);
      } else {
        db.prepare(`INSERT INTO events (id, calendar_id, title, description, location, start, end, all_day, recurring_event_id,
          google_id, etag, remote_updated, dirty, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`).run(
          uid(), cal.id, m.title, m.description, m.location, m.start, m.end, m.all_day, m.recurring_event_id, r.id, m.etag, m.remote_updated, t, t);
      }
      changes++;
    }
    if (full) {
      // Remove previously-synced rows that no longer exist remotely (keep local-only/dirty rows).
      const rows = db.prepare('SELECT id, google_id FROM events WHERE calendar_id = ? AND google_id IS NOT NULL AND dirty = 0').all(cal.id) as any[];
      const cutoff = new Date(Date.now() - 365 * 86400000).toISOString();
      for (const row of rows) {
        if (!seen.has(row.google_id)) {
          const e = db.prepare('SELECT end FROM events WHERE id = ?').get(row.id) as any;
          if (e.end >= cutoff) { db.prepare('DELETE FROM events WHERE id = ?').run(row.id); changes++; }
        }
      }
    }
    if (nextSyncToken) db.prepare('UPDATE calendars SET sync_token = ? WHERE id = ?').run(nextSyncToken, cal.id);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return changes;
}

// A not-yet-uploaded recurring event (local-only series are already expanded and carry series_id).
const isMaster = (e: EventRow) => !!e.recurrence && !e.google_id && !e.series_id;

function localToRemote(e: EventRow, tz: string) {
  const allDay = !!e.all_day;
  const body: any = {
    summary: e.title,
    description: e.description,
    location: e.location,
    start: allDay ? { date: e.start, dateTime: null, timeZone: null } : { dateTime: e.start, date: null, timeZone: tz },
    end: allDay ? { date: e.end, dateTime: null, timeZone: null } : { dateTime: e.end, date: null, timeZone: tz },
  };
  if (isMaster(e)) body.recurrence = [`RRULE:${e.recurrence}`];
  return body;
}

async function push(): Promise<Set<string>> {
  const touched = new Set<string>();
  const tz = userTz();
  // 1. Remote deletions.
  const dels = db.prepare('SELECT * FROM pending_deletes ORDER BY id').all() as any[];
  for (const d of dels) {
    const cal = db.prepare('SELECT * FROM calendars WHERE google_id = ?').get(d.google_calendar_id) as CalendarRow | undefined;
    if (cal && !cal.sync_enabled) continue;
    try {
      await gapi('DELETE', `/calendars/${encodeURIComponent(d.google_calendar_id)}/events/${encodeURIComponent(d.google_event_id)}`);
    } catch (e) {
      if (!(e instanceof GoogleApiError && [404, 410].includes(e.status))) throw e;
    }
    db.prepare('DELETE FROM pending_deletes WHERE id = ?').run(d.id);
    if (cal) touched.add(cal.id);
  }
  // 2. Inserts and updates.
  const rows = db.prepare(`SELECT e.* FROM events e JOIN calendars c ON c.id = e.calendar_id
    WHERE e.dirty = 1 AND c.google_id IS NOT NULL AND c.sync_enabled = 1 AND c.readonly = 0`).all() as unknown as EventRow[];
  for (const e of rows) {
    const cal = getCal(e.calendar_id);
    const base = `/calendars/${encodeURIComponent(cal.google_id!)}/events`;
    let r: any;
    if (e.google_id) {
      try {
        r = await gapi('PATCH', `${base}/${encodeURIComponent(e.google_id)}`, localToRemote(e, tz));
      } catch (err) {
        if (!(err instanceof GoogleApiError && [404, 410].includes(err.status))) throw err;
        r = await gapi('POST', base, localToRemote({ ...e, google_id: null, recurrence: null }, tz)); // deleted remotely: recreate
      }
    } else {
      r = await gapi('POST', base, localToRemote(e, tz));
    }
    if (isMaster(e)) {
      // The master now lives on Google; its instances arrive with the next pull.
      db.prepare('DELETE FROM events WHERE id = ? AND updated_at = ?').run(e.id, e.updated_at);
    } else {
      db.prepare('UPDATE events SET google_id = ?, etag = ?, remote_updated = ?, dirty = CASE WHEN updated_at = ? THEN 0 ELSE 1 END WHERE id = ?')
        .run(r.id, r.etag, r.updated, e.updated_at, e.id);
    }
    touched.add(cal.id);
  }
  return touched;
}

export function startSyncLoop(intervalSec: number) {
  setInterval(() => void runSync(), intervalSec * 1000);
  setTimeout(() => void runSync(), 3000);
}
