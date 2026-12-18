// A small paper card that flips in when the pointer rests on an event or a to-do.
import type { EventApi } from '@fullcalendar/core';
import type { CalEvent, Todo } from './api';
import { t, lang } from './i18n';
import { calById } from './store';
import { h, icon } from './ui';
import { zFormat } from './tz';

let card: HTMLElement | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const loc = () => (lang === 'zh' ? 'zh-CN' : 'en-US');

function when(ev: CalEvent): string {
  if (ev.allDay) {
    const [y, m, d] = ev.start.split('-').map(Number);
    const s = new Date(Date.UTC(y, m - 1, d));
    const e = new Date(Date.parse(ev.end + 'T00:00:00Z') - 86400000);
    const f = (x: Date) => x.toLocaleDateString(loc(), { month: 'short', day: 'numeric', weekday: 'short', timeZone: 'UTC' });
    return `${f(s)}${e > s ? ` – ${f(e)}` : ''} · ${t.allDay}`;
  }
  const day = zFormat(ev.start, loc(), { month: 'short', day: 'numeric', weekday: 'short' });
  const hm = (x: string) => zFormat(x, loc(), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return `${day} · ${hm(ev.start)} – ${hm(ev.end)}`;
}

function build(fe: EventApi): HTMLElement | null {
  const p = fe.extendedProps;
  if (p.kind === 'todo') {
    const td: Todo = p.todo;
    const prio = [t.pNone, t.pLow, t.pMed, t.pHigh][td.priority || 0];
    return h('div', { class: `hovercard todo p${td.priority || 0}` },
      h('div', { class: 'hc-title' }, td.title),
      td.due ? h('div', { class: 'hc-row' }, icon('clock', 12), td.dueAllDay ? td.due : zFormat(td.due, loc(), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })) : null,
      td.priority ? h('div', { class: 'hc-row' }, h('span', { class: 'hc-prio' }), `${t.priority} · ${prio}`) : null,
      td.notes ? h('div', { class: 'hc-notes' }, td.notes) : null);
  }
  const ev: CalEvent | undefined = p.ev;
  if (!ev) return null;
  const cal = calById(ev.calendarId);
  const color = ev.color || cal?.color || 'var(--accent)';
  return h('div', { class: 'hovercard', style: { '--ev': color } as any },
    h('div', { class: 'hc-title' }, ev.title || t.untitled),
    h('div', { class: 'hc-row' }, icon('clock', 12), when(ev), ev.recurringEventId || ev.seriesId ? h('span', { class: 'hc-chip' }, icon('repeat', 10), t.recurring) : null),
    ev.location ? h('div', { class: 'hc-row' }, icon('map', 12), ev.location) : null,
    cal ? h('div', { class: 'hc-row muted' }, h('span', { class: 'dot', style: { background: cal.color } }), cal.name, cal.readonly ? ` · ${t.readOnly}` : '') : null,
    ev.description ? h('div', { class: 'hc-notes' }, ev.description) : null);
}

export function showCard(el: HTMLElement, fe: EventApi) {
  hideCard();
  timer = setTimeout(() => {
    if (!el.isConnected || document.querySelector('.modal-back, .palette-back, .fc-event-dragging')) return;
    const c = build(fe);
    if (!c) return;
    document.body.appendChild(c);
    const r = el.getBoundingClientRect();
    const cw = c.offsetWidth, ch = c.offsetHeight;
    let x = r.right + 10, origin = 'left';
    if (x + cw > innerWidth - 12) { x = r.left - cw - 10; origin = 'right'; }
    if (x < 12) { x = Math.min(Math.max(12, r.left), innerWidth - cw - 12); origin = 'top'; }
    let y = origin === 'top' ? r.bottom + 8 : r.top - 4;
    if (y + ch > innerHeight - 12) y = origin === 'top' ? r.top - ch - 8 : innerHeight - ch - 12;
    c.style.left = `${Math.round(x)}px`;
    c.style.top = `${Math.round(Math.max(12, y))}px`;
    c.dataset.origin = origin;
    card = c;
  }, 320);
}

export function hideCard() {
  clearTimeout(timer);
  if (!card) return;
  const c = card;
  card = null;
  c.classList.add('out');
  setTimeout(() => c.remove(), 160);
}
