// Minimal RRULE expander, used only for recurring events in calendars that are not synced to Google.
// Synced calendars send the RRULE to Google and receive the expanded instances back.
// Supports FREQ=DAILY|WEEKLY|MONTHLY|YEARLY, INTERVAL, COUNT, UNTIL, BYDAY (weekly).
import { HttpError, parseDateTime, tzOffsetMin, wallToUtc } from './util.ts';

const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const MAX_INSTANCES = 400;
const MAX_SPAN_DAYS = 366 * 2;

export function normalizeRrule(r: string | null | undefined): string | null {
  if (!r) return null;
  let s = String(r).trim().replace(/^RRULE:/i, '').toUpperCase();
  if (!s) return null;
  const parts = parseRrule(s);
  if (!['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(parts.FREQ)) throw new HttpError(400, `Unsupported recurrence: ${r}`);
  return s;
}

function parseRrule(s: string): Record<string, string> {
  const o: Record<string, string> = {};
  for (const kv of s.split(';')) {
    const [k, v] = kv.split('=');
    if (k && v) o[k.trim()] = v.trim();
  }
  return o;
}

interface Wall { y: number; mo: number; d: number; h: number; mi: number }

function wallOf(date: Date, tz: string): Wall {
  const shifted = new Date(date.getTime() + tzOffsetMin(date, tz) * 60000);
  return { y: shifted.getUTCFullYear(), mo: shifted.getUTCMonth() + 1, d: shifted.getUTCDate(), h: shifted.getUTCHours(), mi: shifted.getUTCMinutes() };
}

/**
 * Expand into a list of [startOffsetMs] wall-clock occurrence dates.
 * Returns occurrences as {start: Date} for timed or {date: 'YYYY-MM-DD'} for all-day events.
 */
export function expand(rrule: string, start: string, allDay: boolean, tz: string): string[] {
  const r = parseRrule(rrule);
  const freq = r.FREQ;
  const interval = Math.max(1, Number(r.INTERVAL || 1));
  const count = r.COUNT ? Math.min(MAX_INSTANCES, Number(r.COUNT)) : MAX_INSTANCES;
  let until: number | null = null;
  if (r.UNTIL) {
    const u = r.UNTIL;
    const iso = u.length >= 8 ? `${u.slice(0, 4)}-${u.slice(4, 6)}-${u.slice(6, 8)}${u.length > 8 ? `T${u.slice(9, 11)}:${u.slice(11, 13)}:${u.slice(13, 15)}Z` : 'T23:59:59'}` : u;
    until = parseDateTime(iso, tz).getTime();
  }
  const base: Wall = allDay
    ? (() => { const [y, mo, d] = start.split('-').map(Number); return { y, mo, d, h: 0, mi: 0 }; })()
    : wallOf(new Date(start), tz);
  const byday = r.BYDAY ? r.BYDAY.split(',').map((x) => DAYS.indexOf(x.replace(/^[+-]?\d+/, ''))).filter((x) => x >= 0) : [];
  const baseDate = Date.UTC(base.y, base.mo - 1, base.d);
  const limit = baseDate + MAX_SPAN_DAYS * 86400000;

  const out: string[] = [];
  const emit = (y: number, mo: number, d: number): boolean => {
    const day = Date.UTC(y, mo - 1, d);
    const dt = new Date(day);
    // Guard against month overflow (e.g. the 31st in a 30-day month): skip invalid dates.
    if (dt.getUTCDate() !== d) return true;
    if (day < baseDate) return true;
    if (day > limit) return false;
    const inst = allDay
      ? dt.toISOString().slice(0, 10)
      : wallToUtc(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate(), base.h, base.mi, 0, tz).toISOString();
    const t = allDay ? day : new Date(inst).getTime();
    if (until !== null && t > until) return false;
    out.push(inst);
    return out.length < count;
  };

  if (freq === 'DAILY') {
    for (let i = 0; ; i += interval) if (!emit(base.y, base.mo, base.d + i)) break;
  } else if (freq === 'WEEKLY') {
    const days = byday.length ? [...byday].sort() : [new Date(baseDate).getUTCDay()];
    const weekStart = baseDate - new Date(baseDate).getUTCDay() * 86400000;
    outer: for (let w = 0; ; w += interval) {
      for (const wd of days) {
        const dt = new Date(weekStart + (w * 7 + wd) * 86400000);
        if (!emit(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate())) break outer;
      }
    }
  } else if (freq === 'MONTHLY') {
    for (let i = 0; ; i += interval) {
      if (Date.UTC(base.y, base.mo - 1 + i, 1) > limit) break;
      const first = new Date(Date.UTC(base.y, base.mo - 1 + i, 1));
      if (!emit(first.getUTCFullYear(), first.getUTCMonth() + 1, base.d)) break;
    }
  } else if (freq === 'YEARLY') {
    for (let i = 0; ; i += interval) if (!emit(base.y + i, base.mo, base.d)) break;
  }
  return out;
}
