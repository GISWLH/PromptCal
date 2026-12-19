import { db, tx, bumpVersion, getSetting } from './db.ts';
import { config } from './config.ts';
import { expand, normalizeRrule } from './rrule.ts';
import { HttpError, addDaysToDateStr, isDateOnly, nowIso, parseDateTime, uid, zonedDateStr } from './util.ts';

export interface CalendarRow {
  id: string; name: string; color: string; visible: number; is_default: number;
  google_id: string | null; readonly: number; sync_enabled: number; sync_token: string | null;
  created_at: string; updated_at: string;
}

export interface EventRow {
  id: string; calendar_id: string; title: string; description: string; location: string;
  start: string; end: string; all_day: number; color: string | null; recurrence: string | null;
  series_id: string | null; recurring_event_id: string | null; google_id: string | null;
  etag: string | null; remote_updated: string | null; dirty: number; created_at: string; updated_at: string;
}

export interface EventInput {
  calendarId?: string; title?: string; description?: string; location?: string;
  start?: string; end?: string; allDay?: boolean; color?: string | null; recurrence?: string | null;
}

let syncHook: () => void = () => {};
export const setSyncHook = (fn: () => void) => { syncHook = fn; };

export const userTz = (): string => getSetting<string>('timezone', config.defaultTz);

export function changed() {
  bumpVersion();
  syncHook();
}

// ---------- calendars ----------

export function listCalendars(): CalendarRow[] {
  return db.prepare('SELECT * FROM calendars ORDER BY is_default DESC, name').all() as unknown as CalendarRow[];
}

export function getCalendar(id: string): CalendarRow {
  const c = db.prepare('SELECT * FROM calendars WHERE id = ?').get(id) as CalendarRow | undefined;
  if (!c) throw new HttpError(404, `Calendar not found: ${id}`);
  return c;
}

export function defaultCalendar(): CalendarRow {
  return db.prepare('SELECT * FROM calendars WHERE is_default = 1').get() as unknown as CalendarRow;
}

export const isLinked = (c: CalendarRow) => !!c.google_id && !!c.sync_enabled && googleConnected();
export const googleConnected = () => !!getSetting<any>('google_tokens', null)?.refresh_token;

export function calendarJson(c: CalendarRow) {
  return {
    id: c.id, name: c.name, color: c.color, visible: !!c.visible, isDefault: !!c.is_default,
    googleId: c.google_id, readonly: !!c.readonly, syncEnabled: !!c.sync_enabled,
  };
}

export function createCalendar(name: string, color?: string): CalendarRow {
  const t = nowIso();
  const id = uid();
  db.prepare('INSERT INTO calendars (id, name, color, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
    .run(id, name || 'Calendar', color || '#22a06b', t, t);
  changed();
  return getCalendar(id);
}

export function updateCalendar(id: string, p: { name?: string; color?: string; visible?: boolean; syncEnabled?: boolean }) {
  const c = getCalendar(id);
  db.prepare('UPDATE calendars SET name = ?, color = ?, visible = ?, sync_enabled = ?, updated_at = ? WHERE id = ?').run(
    p.name ?? c.name, p.color ?? c.color,
    p.visible === undefined ? c.visible : p.visible ? 1 : 0,
    p.syncEnabled === undefined ? c.sync_enabled : p.syncEnabled ? 1 : 0,
    nowIso(), id,
  );
  // Re-enabling sync should do a fresh full pull.
  if (p.syncEnabled === true && !c.sync_enabled) db.prepare('UPDATE calendars SET sync_token = NULL WHERE id = ?').run(id);
  changed();
  return getCalendar(id);
}

/** Removes a calendar locally (never deletes anything on Google). */
export function deleteCalendar(id: string) {
  const c = getCalendar(id);
  if (c.is_default) throw new HttpError(400, 'The default calendar cannot be deleted');
  db.prepare('DELETE FROM calendars WHERE id = ?').run(id);
  changed();
}

// ---------- events ----------

export function eventJson(e: EventRow) {
  return {
    id: e.id, calendarId: e.calendar_id, title: e.title, description: e.description, location: e.location,
    start: e.start, end: e.end, allDay: !!e.all_day, color: e.color, recurrence: e.recurrence,
    seriesId: e.series_id, recurringEventId: e.recurring_event_id, googleId: e.google_id,
    updatedAt: e.updated_at,
  };
}

export function getEvent(id: string): EventRow {
  const e = db.prepare('SELECT * FROM events WHERE id = ?').get(id) as EventRow | undefined;
  if (!e) throw new HttpError(404, `Event not found: ${id}`);
  return e;
}

export function listEvents(opts: { from?: string; to?: string; q?: string; calendarId?: string; limit?: number }): EventRow[] {
  const where: string[] = [];
  const args: any[] = [];
  // All-day events store plain dates; pad the window by a day so they are compared safely.
  if (opts.to) { where.push('start < ?'); args.push(new Date(new Date(opts.to).getTime() + 86400000).toISOString()); }
  if (opts.from) { where.push('end > ?'); args.push(new Date(new Date(opts.from).getTime() - 86400000).toISOString().slice(0, 10)); }
  if (opts.calendarId) { where.push('calendar_id = ?'); args.push(opts.calendarId); }
  if (opts.q) {
    where.push('(title LIKE ? OR description LIKE ? OR location LIKE ?)');
    const like = `%${opts.q}%`;
    args.push(like, like, like);
  }
  const sql = `SELECT * FROM events ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY start LIMIT ?`;
  args.push(opts.limit ?? 5000);
  const rows = db.prepare(sql).all(...args) as unknown as EventRow[];
  // Precise filter (the SQL window is padded).
  if (opts.from || opts.to) {
    const tz = userTz();
    const f = opts.from ? new Date(opts.from).getTime() : -Infinity;
    const t = opts.to ? new Date(opts.to).getTime() : Infinity;
    return rows.filter((e) => {
      const s = e.all_day ? parseDateTime(e.start, tz).getTime() : new Date(e.start).getTime();
      const en = e.all_day ? parseDateTime(e.end, tz).getTime() : new Date(e.end).getTime();
      return s < t && en > f;
    });
  }
  return rows;
}

interface Normalized { start: string; end: string; allDay: boolean }

/** Normalize times: timed -> UTC ISO; all-day -> YYYY-MM-DD with exclusive end. */
function normalizeTimes(start: string, end: string | undefined | null, allDay: boolean, tz: string): Normalized {
  if (allDay) {
    const s = isDateOnly(start) ? start : zonedDateStr(parseDateTime(start, tz), tz);
    let e = end ? (isDateOnly(end) ? end : zonedDateStr(parseDateTime(end, tz), tz)) : addDaysToDateStr(s, 1);
    if (e <= s) e = addDaysToDateStr(s, 1);
    return { start: s, end: e, allDay: true };
  }
  const sd = parseDateTime(start, tz);
  let ed = end ? parseDateTime(end, tz) : new Date(sd.getTime() + 3600000);
  if (ed.getTime() <= sd.getTime()) ed = new Date(sd.getTime() + 3600000);
  return { start: sd.toISOString(), end: ed.toISOString(), allDay: false };
}

function assertWritable(c: CalendarRow) {
  if (c.readonly) throw new HttpError(403, `Calendar "${c.name}" is read-only`);
}

export function createEvent(input: EventInput): EventRow[] {
  const tz = userTz();
  const cal = input.calendarId ? getCalendar(input.calendarId) : defaultCalendar();
  assertWritable(cal);
  if (!input.start) throw new HttpError(400, 'start is required');
  const allDay = input.allDay ?? isDateOnly(input.start);
  const n = normalizeTimes(input.start, input.end, allDay, tz);
  const rrule = normalizeRrule(input.recurrence);
  const t = nowIso();
  const linked = isLinked(cal);
  const base = {
    title: (input.title || '').trim() || '(untitled)', description: input.description || '', location: input.location || '',
    color: input.color || null,
  };
  const insert = db.prepare(`INSERT INTO events (id, calendar_id, title, description, location, start, end, all_day, color,
    recurrence, series_id, dirty, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

  const ids: string[] = [];
  tx(() => {
    if (rrule && !linked) {
      // Local-only calendar: materialize instances that share a series_id.
      const seriesId = uid();
      const dur = n.allDay
        ? (Date.parse(n.end) - Date.parse(n.start)) / 86400000
        : new Date(n.end).getTime() - new Date(n.start).getTime();
      for (const s of expand(rrule, n.start, n.allDay, tz)) {
        const e = n.allDay ? addDaysToDateStr(s, dur) : new Date(new Date(s).getTime() + dur).toISOString();
        const id = uid();
        insert.run(id, cal.id, base.title, base.description, base.location, s, e, n.allDay ? 1 : 0, base.color, rrule, seriesId, 0, t, t);
        ids.push(id);
      }
    } else {
      const id = uid();
      insert.run(id, cal.id, base.title, base.description, base.location, n.start, n.end, n.allDay ? 1 : 0, base.color,
        rrule, null, linked ? 1 : 0, t, t);
      ids.push(id);
    }
  });
  changed();
  return ids.map(getEvent);
}

export function updateEvent(id: string, p: EventInput): EventRow {
  const tz = userTz();
  const e = getEvent(id);
  const oldCal = getCalendar(e.calendar_id);
  assertWritable(oldCal);
  const newCal = p.calendarId && p.calendarId !== e.calendar_id ? getCalendar(p.calendarId) : oldCal;
  assertWritable(newCal);

  const allDay = p.allDay ?? (p.start ? isDateOnly(p.start) : !!e.all_day);
  let start = p.start ?? e.start;
  let end = p.end ?? (p.start && !p.end ? null : e.end);
  if (p.start && !p.end) {
    // Keep duration when only the start moves.
    if (!!e.all_day === allDay) {
      if (allDay) {
        const days = (Date.parse(e.end) - Date.parse(e.start)) / 86400000;
        const s = isDateOnly(start) ? start : zonedDateStr(parseDateTime(start, tz), tz);
        end = addDaysToDateStr(s, days);
      } else {
        const dur = new Date(e.end).getTime() - new Date(e.start).getTime();
        end = new Date(parseDateTime(start, tz).getTime() + dur).toISOString();
      }
    }
  }
  if (allDay !== !!e.all_day && !p.start) {
    // Toggling all-day without new times: convert the existing start.
    start = allDay ? zonedDateStr(new Date(e.all_day ? parseDateTime(e.start, tz) : e.start), tz) : `${e.start.slice(0, 10)}T09:00:00`;
    end = null;
  }
  const n = normalizeTimes(start, end, allDay, tz);
  const t = nowIso();

  tx(() => {
    let googleId = e.google_id;
    let etag = e.etag;
    if (newCal.id !== oldCal.id && e.google_id) {
      // Moving across calendars: delete from the old Google calendar, recreate in the new one.
      if (oldCal.google_id) {
        db.prepare('INSERT INTO pending_deletes (google_calendar_id, google_event_id, created_at) VALUES (?, ?, ?)')
          .run(oldCal.google_id, e.google_id, t);
      }
      googleId = null;
      etag = null;
    }
    db.prepare(`UPDATE events SET calendar_id = ?, title = ?, description = ?, location = ?, start = ?, end = ?, all_day = ?,
      color = ?, google_id = ?, etag = ?, dirty = ?, updated_at = ? WHERE id = ?`).run(
      newCal.id, p.title !== undefined ? (p.title.trim() || '(untitled)') : e.title,
      p.description ?? e.description, p.location ?? e.location, n.start, n.end, n.allDay ? 1 : 0,
      p.color !== undefined ? p.color : e.color, googleId, etag, isLinked(newCal) ? 1 : 0, t, id,
    );
  });
  changed();
  return getEvent(id);
}

/** scope 'series' removes all instances of a recurring series (and the Google master). */
export function deleteEvent(id: string, scope: 'single' | 'series' = 'single'): number {
  const e = getEvent(id);
  const cal = getCalendar(e.calendar_id);
  assertWritable(cal);
  const t = nowIso();
  let removed = 0;
  tx(() => {
    const queue = (gid: string) => {
      if (cal.google_id) db.prepare('INSERT INTO pending_deletes (google_calendar_id, google_event_id, created_at) VALUES (?, ?, ?)')
        .run(cal.google_id, gid, t);
    };
    if (scope === 'series' && e.recurring_event_id) {
      queue(e.recurring_event_id);
      removed = Number(db.prepare('DELETE FROM events WHERE calendar_id = ? AND recurring_event_id = ?').run(cal.id, e.recurring_event_id).changes);
    } else if (scope === 'series' && e.series_id) {
      const rows = db.prepare('SELECT google_id FROM events WHERE series_id = ? AND google_id IS NOT NULL').all(e.series_id) as any[];
      rows.forEach((r) => queue(r.google_id));
      removed = Number(db.prepare('DELETE FROM events WHERE series_id = ?').run(e.series_id).changes);
    } else {
      if (e.google_id) queue(e.google_id);
      removed = Number(db.prepare('DELETE FROM events WHERE id = ?').run(id).changes);
    }
  });
  changed();
  return removed;
}

// ---------- todos ----------

export interface TodoRow {
  id: string; title: string; notes: string; due: string | null; due_all_day: number; done: number;
  priority: number; sort: number; google_id: string | null; etag: string | null; remote_updated: string | null;
  dirty: number; created_at: string; updated_at: string; completed_at: string | null;
}

export interface TodoInput { title?: string; notes?: string; due?: string | null; done?: boolean; priority?: number; sort?: number }

export function todoJson(t: TodoRow) {
  return {
    id: t.id, title: t.title, notes: t.notes, due: t.due, dueAllDay: !!t.due_all_day, done: !!t.done,
    priority: t.priority, sort: t.sort, googleId: t.google_id, completedAt: t.completed_at, updatedAt: t.updated_at,
  };
}

export function getTodo(id: string): TodoRow {
  const t = db.prepare('SELECT * FROM todos WHERE id = ?').get(id) as TodoRow | undefined;
  if (!t) throw new HttpError(404, `Todo not found: ${id}`);
  return t;
}

export function listTodos(opts: { includeDone?: boolean; q?: string } = {}): TodoRow[] {
  const where: string[] = [];
  const args: any[] = [];
  if (!opts.includeDone) where.push('(done = 0 OR completed_at > ?)'), args.push(new Date(Date.now() - 2 * 86400000).toISOString());
  if (opts.q) { where.push('(title LIKE ? OR notes LIKE ?)'); args.push(`%${opts.q}%`, `%${opts.q}%`); }
  return db.prepare(`SELECT * FROM todos ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY done, CASE WHEN due IS NULL THEN 1 ELSE 0 END, due, sort, created_at`).all(...args) as unknown as TodoRow[];
}

function normDue(due: string | null | undefined, tz: string): { due: string | null; allDay: number } {
  if (!due) return { due: null, allDay: 1 };
  if (isDateOnly(due)) return { due, allDay: 1 };
  return { due: parseDateTime(due, tz).toISOString(), allDay: 0 };
}

const todoSyncLinked = () => {
  const def = defaultCalendar();
  return !!def && isLinked(def) && !def.readonly;
};

export function createTodo(p: TodoInput): TodoRow {
  if (!p.title?.trim()) throw new HttpError(400, 'title is required');
  const t = nowIso();
  const id = uid();
  const d = normDue(p.due, userTz());
  const maxSort = (db.prepare('SELECT COALESCE(MAX(sort), 0) AS m FROM todos').get() as any).m as number;
  const dirty = d.due && todoSyncLinked() ? 1 : 0;
  db.prepare(`INSERT INTO todos (id, title, notes, due, due_all_day, done, priority, sort, dirty, created_at, updated_at, completed_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    id, p.title.trim(), p.notes || '', d.due, d.allDay, p.done ? 1 : 0, p.priority ?? 0, p.sort ?? maxSort + 1, dirty, t, t, p.done ? t : null,
  );
  changed();
  return getTodo(id);
}

export function updateTodo(id: string, p: TodoInput): TodoRow {
  const cur = getTodo(id);
  const t = nowIso();
  const d = p.due !== undefined ? normDue(p.due, userTz()) : { due: cur.due, allDay: cur.due_all_day };
  const done = p.done === undefined ? cur.done : p.done ? 1 : 0;
  const def = defaultCalendar();
  tx(() => {
    let googleId = cur.google_id;
    let etag = cur.etag;
    let remoteUpdated = cur.remote_updated;
    let dirty = d.due && todoSyncLinked() ? 1 : 0;
    if (cur.google_id && !d.due) {
      // Clearing the due date removes the calendar event from Google while keeping the undated todo locally.
      if (def?.google_id) {
        db.prepare('INSERT INTO pending_deletes (google_calendar_id, google_event_id, created_at) VALUES (?, ?, ?)')
          .run(def.google_id, cur.google_id, t);
      }
      googleId = null;
      etag = null;
      remoteUpdated = null;
      dirty = 0;
    }
    db.prepare(`UPDATE todos SET title = ?, notes = ?, due = ?, due_all_day = ?, done = ?, priority = ?, sort = ?,
      google_id = ?, etag = ?, remote_updated = ?, dirty = ?, updated_at = ?, completed_at = ? WHERE id = ?`).run(
      p.title?.trim() || cur.title, p.notes ?? cur.notes, d.due, d.allDay, done, p.priority ?? cur.priority, p.sort ?? cur.sort,
      googleId, etag, remoteUpdated, dirty, t, done ? (cur.completed_at || t) : null, id,
    );
  });
  changed();
  return getTodo(id);
}

export function deleteTodo(id: string) {
  const cur = getTodo(id);
  const def = defaultCalendar();
  tx(() => {
    if (cur.google_id && def?.google_id) {
      db.prepare('INSERT INTO pending_deletes (google_calendar_id, google_event_id, created_at) VALUES (?, ?, ?)')
        .run(def.google_id, cur.google_id, nowIso());
    }
    db.prepare('DELETE FROM todos WHERE id = ?').run(id);
  });
  changed();
}
