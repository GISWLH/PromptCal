// The app's timezone is fixed (default UTC+8, Asia/Shanghai) and independent of the computer's zone.
// FullCalendar runs in 'UTC' mode and is fed "wall time" strings in TZ, so its Date objects are
// UTC-coerced wall times: read them with getUTC*/toISOString and convert back with fcToIso().

export const DEFAULT_TZ = 'Asia/Shanghai';
export const TZ: string = (() => {
  const v = localStorage.getItem('pc.tz') || DEFAULT_TZ;
  try { new Intl.DateTimeFormat('en-US', { timeZone: v }); return v; } catch { return DEFAULT_TZ; }
})();

const fmt = new Intl.DateTimeFormat('en-US', {
  timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
});

/** Offset of TZ from UTC at instant t, in ms. */
function offset(t: number): number {
  const p: Record<string, number> = {};
  for (const x of fmt.formatToParts(new Date(t))) if (x.type !== 'literal') p[x.type] = Number(x.value);
  const wall = Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second);
  return wall - Math.floor(t / 1000) * 1000;
}

/** Instant (ms) -> wall time in TZ expressed as UTC ms. */
export const toWallMs = (t: number) => t + offset(t);
/** Wall time in TZ (as UTC ms) -> instant (ms). */
export const fromWallMs = (w: number) => w - offset(w - offset(w));

const wallStr = (w: number) => new Date(w).toISOString().slice(0, 19);

/** ISO instant -> "YYYY-MM-DDTHH:mm:ss" wall time in TZ (for FullCalendar). */
export const isoToFc = (iso: string) => wallStr(toWallMs(new Date(iso).getTime()));
/** FullCalendar (UTC-coerced) Date -> ISO instant. */
export const fcToIso = (d: Date) => new Date(fromWallMs(d.getTime())).toISOString();
/** FullCalendar (UTC-coerced) Date -> "YYYY-MM-DD". */
export const fcYmd = (d: Date) => d.toISOString().slice(0, 10);

/** Real instant -> date / time strings in TZ. */
export const zYmd = (d: Date | string | number) => wallStr(toWallMs(new Date(d).getTime())).slice(0, 10);
export const zHm = (d: Date | string | number) => wallStr(toWallMs(new Date(d).getTime())).slice(11, 16);
export const zToday = () => zYmd(Date.now());
/** "YYYY-MM-DD" + "HH:mm" wall time in TZ -> ISO instant. */
export const wallToIso = (date: string, time: string) => new Date(fromWallMs(Date.parse(`${date}T${time || '00:00'}:00Z`))).toISOString();
/** Wall ms <-> date/time strings. */
export const wallMsOf = (date: string, time: string) => Date.parse(`${date}T${time || '00:00'}:00Z`);
export const wallParts = (w: number) => { const s = wallStr(w); return { date: s.slice(0, 10), time: s.slice(11, 16) }; };

/** "Now" for FullCalendar (wall time string). */
export const fcNow = () => wallStr(toWallMs(Date.now()));

/** Formats an instant in TZ. */
export const zFormat = (d: Date | string, locale: string, opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(locale, { ...opts, timeZone: TZ }).format(new Date(d));
