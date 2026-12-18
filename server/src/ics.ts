// Read-only iCalendar feed: subscribe from any calendar app (Samsung Calendar via Google "From URL", Outlook, iOS...).
import { listCalendars, listEvents, listTodos } from './events.ts';

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const utc = (iso: string) => iso.replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const date = (d: string) => d.replace(/-/g, '');

function fold(line: string): string {
  const out: string[] = [];
  let cur = line;
  while (Buffer.byteLength(cur) > 74) {
    let n = 74;
    while (Buffer.byteLength(cur.slice(0, n)) > 74) n--;
    out.push(cur.slice(0, n));
    cur = ' ' + cur.slice(n);
  }
  out.push(cur);
  return out.join('\r\n');
}

export function buildIcs(): string {
  const now = Date.now();
  const visible = new Set(listCalendars().filter((c) => c.visible).map((c) => c.id));
  const events = listEvents({ from: new Date(now - 90 * 86400000).toISOString(), to: new Date(now + 400 * 86400000).toISOString() })
    .filter((e) => visible.has(e.calendar_id));
  const stamp = utc(new Date().toISOString());
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PromptCal//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:PromptCal'];
  for (const e of events) {
    lines.push('BEGIN:VEVENT', `UID:${e.id}@promptcal`, `DTSTAMP:${stamp}`, `SUMMARY:${esc(e.title)}`);
    if (e.all_day) lines.push(`DTSTART;VALUE=DATE:${date(e.start)}`, `DTEND;VALUE=DATE:${date(e.end)}`);
    else lines.push(`DTSTART:${utc(e.start)}`, `DTEND:${utc(e.end)}`);
    if (e.location) lines.push(`LOCATION:${esc(e.location)}`);
    if (e.description) lines.push(`DESCRIPTION:${esc(e.description)}`);
    lines.push(`LAST-MODIFIED:${utc(e.updated_at)}`, 'END:VEVENT');
  }
  for (const t of listTodos({ includeDone: false })) {
    if (!t.due || t.done) continue;
    lines.push('BEGIN:VTODO', `UID:${t.id}@promptcal`, `DTSTAMP:${stamp}`, `SUMMARY:${esc(t.title)}`,
      t.due_all_day ? `DUE;VALUE=DATE:${date(t.due)}` : `DUE:${utc(t.due)}`, 'END:VTODO');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
