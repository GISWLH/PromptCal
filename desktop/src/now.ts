// "Now" chip in the top bar: a ring that fills as the day passes, and what's on now / next.
import { api, type CalEvent } from './api';
import { t, lang } from './i18n';
import { onStore, store } from './store';
import { openEventEditor } from './editors';
import { h } from './ui';
import { zToday, wallToIso, zFormat } from './tz';

export function buildNow(): HTMLElement {
  const ring = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  ring.setAttribute('viewBox', '0 0 24 24');
  ring.setAttribute('class', 'now-ring');
  ring.innerHTML = '<circle class="track" cx="12" cy="12" r="9"/><circle class="fill" cx="12" cy="12" r="9" pathLength="100"/><circle class="tip" cx="21" cy="12" r="2"/>';
  const label = h('span', { class: 'now-label' });
  const el = h('button', { class: 'now' }, ring, label);
  let today: CalEvent[] = [];
  let day = '';
  let target: CalEvent | null = null;

  async function load() {
    day = zToday();
    const next = new Date(Date.parse(day + 'T12:00:00Z') + 86400000).toISOString().slice(0, 10);
    try {
      const rows = await api<CalEvent[]>('GET', `/api/events?from=${encodeURIComponent(wallToIso(day, '00:00'))}&to=${encodeURIComponent(wallToIso(next, '00:00'))}`);
      const hidden = new Set(store.calendars.filter((c) => !c.visible).map((c) => c.id));
      today = rows.filter((e) => !e.allDay && !hidden.has(e.calendarId)).sort((a, b) => a.start.localeCompare(b.start));
    } catch { /* offline: keep the last list */ }
    render();
  }

  function render() {
    const now = Date.now();
    if (zToday() !== day) { void load(); return; }
    const start = Date.parse(wallToIso(day, '00:00'));
    const pct = Math.min(100, Math.max(0, ((now - start) / 86400000) * 100));
    const fill = ring.querySelector('.fill') as SVGCircleElement;
    fill.style.strokeDashoffset = String(100 - pct);
    (ring.querySelector('.tip') as SVGCircleElement).setAttribute('transform', `rotate(${pct * 3.6} 12 12)`);
    const cur = today.find((e) => Date.parse(e.start) <= now && Date.parse(e.end) > now);
    const nxt = today.find((e) => Date.parse(e.start) > now);
    const mins = (ms: number) => Math.max(1, Math.round(ms / 60000));
    const hm = (iso: string) => zFormat(iso, lang === 'zh' ? 'zh-CN' : 'en-US', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    target = cur || nxt || null;
    el.classList.toggle('live', !!cur);
    if (cur) {
      label.replaceChildren(h('b', {}, t.nowOn), h('span', { class: 'now-t' }, cur.title), h('i', {}, t.endsIn.replace('{n}', String(mins(Date.parse(cur.end) - now)))));
    } else if (nxt) {
      const d = Date.parse(nxt.start) - now;
      const rel = d < 3600000 ? t.inMin.replace('{n}', String(mins(d))) : t.inHr.replace('{h}', String(Math.floor(d / 3600000))).replace('{m}', String(Math.floor((d % 3600000) / 60000)));
      label.replaceChildren(h('b', {}, hm(nxt.start)), h('span', { class: 'now-t' }, nxt.title), h('i', {}, rel));
    } else {
      label.replaceChildren(h('i', {}, t.freeRest));
    }
    el.title = t.dayPct.replace('{p}', String(Math.round(pct)));
  }

  el.addEventListener('click', () => {
    if (target) openEventEditor({ event: target });
    else store.fc?.today();
  });

  let lastLoad = 0;
  const soon = () => { if (Date.now() - lastLoad > 3000) { lastLoad = Date.now(); void load(); } };
  onStore(soon);
  window.addEventListener('pc:now', soon);
  setInterval(render, 30000);
  setInterval(() => void load(), 5 * 60000);
  void load();
  return el;
}

/** Re-read today's events after the calendar changes (e.g. an edit). */
export function nudgeNow() { window.dispatchEvent(new Event('pc:now')); }
