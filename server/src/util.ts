import crypto from 'node:crypto';

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const uid = () => crypto.randomUUID();
export const nowIso = () => new Date().toISOString();

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const WALL_RE = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?$/;

export const isDateOnly = (s: string) => DATE_RE.test(s);

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function partsIn(date: Date, tz: string) {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short',
    });
    fmtCache.set(tz, f);
  }
  const o: Record<string, string> = {};
  for (const p of f.formatToParts(date)) o[p.type] = p.value;
  return { y: +o.year, mo: +o.month, d: +o.day, h: +o.hour, mi: +o.minute, s: +o.second, wd: o.weekday };
}

/** Offset of tz from UTC at the given instant, in minutes (e.g. +480 for Asia/Shanghai). */
export function tzOffsetMin(date: Date, tz: string): number {
  const p = partsIn(date, tz);
  const asUtc = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s);
  return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60000);
}

/** Convert a wall-clock time in tz to a UTC Date. */
export function wallToUtc(y: number, mo: number, d: number, h: number, mi: number, s: number, tz: string): Date {
  const guess = Date.UTC(y, mo - 1, d, h, mi, s);
  let off = tzOffsetMin(new Date(guess), tz);
  let t = guess - off * 60000;
  const off2 = tzOffsetMin(new Date(t), tz);
  if (off2 !== off) t = guess - off2 * 60000;
  return new Date(t);
}

/** Parse a datetime string; strings without an offset are interpreted as wall time in tz. */
export function parseDateTime(s: string, tz: string): Date {
  const str = String(s).trim();
  const m = WALL_RE.exec(str);
  if (m) return wallToUtc(+m[1], +m[2], +m[3], +m[4], +m[5], +(m[6] || 0), tz);
  if (DATE_RE.test(str)) {
    const [y, mo, d] = str.split('-').map(Number);
    return wallToUtc(y, mo, d, 0, 0, 0, tz);
  }
  const dt = new Date(str);
  if (isNaN(dt.getTime())) throw new HttpError(400, `Invalid datetime: ${s}`);
  return dt;
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

/** Format an instant as an ISO string with the tz offset, e.g. 2026-12-18T15:00+08:00 */
export function toZonedIso(date: Date, tz: string): string {
  const p = partsIn(date, tz);
  const off = tzOffsetMin(date, tz);
  const sign = off >= 0 ? '+' : '-';
  const a = Math.abs(off);
  return `${p.y}-${pad(p.mo)}-${pad(p.d)}T${pad(p.h)}:${pad(p.mi)}${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}

export function zonedDateStr(date: Date, tz: string): string {
  const p = partsIn(date, tz);
  return `${p.y}-${pad(p.mo)}-${pad(p.d)}`;
}

export function zonedWeekday(date: Date, tz: string): string {
  return partsIn(date, tz).wd;
}

export function addDaysToDateStr(s: string, days: number): string {
  const [y, mo, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, mo - 1, d + days));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export function isValidTz(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}
