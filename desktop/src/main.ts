import { Calendar, type EventInput, type EventApi } from '@fullcalendar/core';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import listPlugin from '@fullcalendar/list';
import multiMonthPlugin from '@fullcalendar/multimonth';
import interactionPlugin from '@fullcalendar/interaction';
import zhLocale from '@fullcalendar/core/locales/zh-cn';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { api, ApiError, inTauri, openUrl, type CalEvent, type Settings } from './api';
import { t, lang } from './i18n';
import { store, loadCached, refreshAll, mutate, calById, loadTodos } from './store';
import { openEventEditor, openTodoEditor } from './editors';
import { buildSidebar } from './sidebar';
import { buildInbox } from './inbox';
import { startObsidianSync } from './obsidian';
import { buildChat } from './chat';
import { openSettings, applyAppearance, applyWindowPrefs } from './settings';
import { h, icon, toast } from './ui';
import { TZ, isoToFc, fcToIso, fcYmd, fcNow } from './tz';
import './styles.css';

applyAppearance();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyAppearance);
loadCached();

const VIEWS: [string, string][] = [['dayGridMonth', t.month], ['timeGridWeek', t.week], ['timeGridDay', t.day], ['listWeek', t.agenda], ['multiMonthYear', t.year]];
let view = localStorage.getItem('pc.view') || 'dayGridMonth';
let sidebarOpen = localStorage.getItem('pc.sidebar') !== '0';
let inboxOpen = localStorage.getItem('pc.inboxOpen') !== '0';

// ---------- layout ----------
const titleEl = h('div', { class: 'title', 'data-tauri-drag-region': true });
const viewBtns = h('div', { class: 'seg' });
const syncDot = h('span', { class: 'sync-dot' });

const win = inTauri ? getCurrentWindow() : null;
const header = h('header', { class: 'topbar', 'data-tauri-drag-region': true },
  titleEl,
  h('div', { class: 'nav' },
    h('button', { class: 'icon-btn', onclick: () => store.fc?.prev() }, icon('left')),
    h('button', { class: 'btn ghost small today-btn', onclick: () => store.fc?.today() }, t.today),
    h('button', { class: 'icon-btn', onclick: () => store.fc?.next() }, icon('right'))),
  h('div', { class: 'spacer', 'data-tauri-drag-region': true }),
  viewBtns,
  h('div', { class: 'tools' },
    syncDot,
    h('button', { class: 'icon-btn', onclick: () => toggleInbox() }, icon('inbox')),
    h('button', { class: 'icon-btn', onclick: () => toggleSidebar() }, icon('list')),
    h('button', { class: 'icon-btn', onclick: () => void openSettings(store.online ? 'appearance' : 'connection') }, icon('gear')),
    inTauri ? h('button', { class: 'icon-btn', onclick: () => void win?.hide() }, icon('minus')) : null),
);

const calEl = h('div', { class: 'cal' });
const main = h('main', { class: `body ${sidebarOpen ? '' : 'no-side'} ${inboxOpen ? '' : 'no-inbox'}` }, buildInbox(), h('div', { class: 'cal-wrap' }, calEl), buildSidebar());
const shell = h('div', { class: 'shell' }, header, main, buildChat(), h('div', { class: 'resize-grip' }));
document.getElementById('app')!.appendChild(shell);

// Frameless window: resize from the bottom-right grip.
shell.querySelector('.resize-grip')!.addEventListener('mousedown', (e) => {
  e.preventDefault();
  void win?.startResizeDragging('SouthEast');
});

function toggleSidebar() {
  sidebarOpen = !sidebarOpen;
  localStorage.setItem('pc.sidebar', sidebarOpen ? '1' : '0');
  main.classList.toggle('no-side', !sidebarOpen);
  setTimeout(() => store.fc?.updateSize(), 220);
}

function toggleInbox() {
  inboxOpen = !inboxOpen;
  localStorage.setItem('pc.inboxOpen', inboxOpen ? '1' : '0');
  main.classList.toggle('no-inbox', !inboxOpen);
  setTimeout(() => store.fc?.updateSize(), 220);
}

// Links never navigate the webview; they open in the system browser.
document.addEventListener('click', (e) => {
  const a = (e.target as HTMLElement).closest?.('a[href]') as HTMLAnchorElement | null;
  if (!a || !/^https?:/i.test(a.href)) return;
  e.preventDefault();
  void openUrl(a.href);
});

function renderViewBtns() {
  viewBtns.replaceChildren(...VIEWS.map(([v, label]) =>
    h('button', { class: v === view ? 'active' : '', onclick: () => { view = v; localStorage.setItem('pc.view', v); store.fc?.changeView(v); renderViewBtns(); } }, label)));
}
renderViewBtns();

// ---------- calendar ----------
const evColor = (e: CalEvent) => e.color || calById(e.calendarId)?.color || '#4f7cff';

function toInput(e: CalEvent): EventInput {
  const cal = calById(e.calendarId);
  return {
    id: e.id, title: e.title, start: e.allDay ? e.start : isoToFc(e.start), end: e.allDay ? e.end : isoToFc(e.end), allDay: e.allDay,
    backgroundColor: evColor(e), borderColor: evColor(e),
    editable: !cal?.readonly,
    extendedProps: { kind: 'event', ev: e },
    classNames: [e.recurringEventId || e.seriesId ? 'recurring' : ''],
  };
}

function eventPayload(fe: EventApi) {
  const s = fe.start!;
  if (fe.allDay) {
    const e = fe.end || new Date(s.getTime() + 86400000);
    return { allDay: true, start: fcYmd(s), end: fcYmd(e) };
  }
  const e = fe.end || new Date(s.getTime() + 3600000);
  return { allDay: false, start: fcToIso(s), end: fcToIso(e) };
}

const CACHE_KEY = `cache.events.${TZ}`;
let lastEvents: EventInput[] = JSON.parse(localStorage.getItem(CACHE_KEY) || '[]');

const fc = new Calendar(calEl, {
  plugins: [dayGridPlugin, timeGridPlugin, listPlugin, multiMonthPlugin, interactionPlugin],
  initialView: view,
  timeZone: 'UTC', // wall times in TZ are fed as UTC-coerced strings; see tz.ts
  now: fcNow,
  locale: lang === 'zh' ? zhLocale : 'en',
  headerToolbar: false,
  height: '100%',
  firstDay: 1,
  nowIndicator: true,
  navLinks: true,
  editable: true,
  selectable: true,
  selectMirror: true,
  droppable: true,
  dayMaxEvents: true,
  expandRows: true,
  dayHeaderContent: (arg) => {
    if (!arg.view.type.startsWith('timeGrid')) return true; // FullCalendar's own (timezone-safe) text
    const wd = arg.date.toLocaleDateString(lang === 'zh' ? 'zh-CN' : 'en-US', { weekday: 'short', timeZone: 'UTC' });
    return { domNodes: [h('div', { class: 'day-head' }, h('span', {}, wd), h('span', { class: 'dn' }, String(arg.date.getUTCDate())))] };
  },
  dayCellContent: (arg) => (lang === 'zh' ? arg.dayNumberText.replace('日', '') : arg.dayNumberText),
  weekNumbers: false,
  scrollTime: '08:00:00',
  slotDuration: '00:30:00',
  eventTimeFormat: { hour: '2-digit', minute: '2-digit', hour12: false },
  slotLabelFormat: { hour: '2-digit', minute: '2-digit', hour12: false },
  multiMonthMaxColumns: 4,
  views: { listWeek: { listDayFormat: { weekday: 'long', month: 'short', day: 'numeric' }, listDaySideFormat: false } },
  datesSet: (arg) => { titleEl.textContent = arg.view.title; },
  eventSources: [
    {
      id: 'events',
      events: async (info, ok, fail) => {
        try {
          const rows = await api<CalEvent[]>('GET', `/api/events?from=${encodeURIComponent(fcToIso(info.start))}&to=${encodeURIComponent(fcToIso(info.end))}`);
          const hidden = new Set(store.calendars.filter((c) => !c.visible).map((c) => c.id));
          lastEvents = rows.filter((e) => !hidden.has(e.calendarId)).map(toInput);
          localStorage.setItem(CACHE_KEY, JSON.stringify(lastEvents.slice(0, 1500)));
          setOnline(true);
          ok(lastEvents);
        } catch (e) {
          if (e instanceof ApiError && e.kind !== 'http') { setOnline(false, e); ok(lastEvents); }
          else fail(e as Error);
        }
      },
    },
    {
      id: 'todos',
      events: (_info, ok) => ok(store.todos.filter((x) => x.due).map((x) => ({
        id: `todo:${x.id}`, title: x.title, start: x.dueAllDay ? x.due! : isoToFc(x.due!), allDay: x.dueAllDay, durationEditable: false,
        classNames: ['todo-ev', `p${x.priority || 0}`, x.done ? 'done' : ''], extendedProps: { kind: 'todo', todo: x },
        backgroundColor: 'transparent', borderColor: 'transparent', textColor: 'inherit',
      }))),
    },
  ],
  eventContent: (arg) => {
    if (arg.event.extendedProps.kind !== 'todo') return true; // default rendering
    const td = arg.event.extendedProps.todo;
    const box = h('span', { class: `todo-check ${td.done ? 'on' : ''}` }, td.done ? icon('check', 10) : null);
    box.addEventListener('mousedown', (e) => e.stopPropagation());
    box.addEventListener('click', (e) => { e.stopPropagation(); void mutate(() => api('PATCH', `/api/todos/${td.id}`, { done: !td.done }), 'todos'); });
    return { domNodes: [h('div', { class: 'todo-chip' }, box, h('span', { class: 'todo-chip-title' }, arg.event.title))] };
  },
  eventDidMount: (arg) => {
    const ev: CalEvent | undefined = arg.event.extendedProps.ev;
    if (ev) arg.el.style.setProperty('--ev', evColor(ev));
  },
  select: (info) => {
    openEventEditor(info.allDay
      ? { startDate: fcYmd(info.start), endDate: fcYmd(info.end), allDay: true }
      : { start: new Date(fcToIso(info.start)), end: new Date(fcToIso(info.end)), allDay: false });
    fc.unselect();
  },
  eventClick: (info) => {
    info.jsEvent.preventDefault();
    const p = info.event.extendedProps;
    if (p.kind === 'todo') openTodoEditor(p.todo);
    else openEventEditor({ event: p.ev });
  },
  eventDrop: async (info) => {
    const p = info.event.extendedProps;
    if (p.kind === 'todo') {
      const s = info.event.start!;
      const due = info.event.allDay ? fcYmd(s) : fcToIso(s);
      if (await mutate(() => api('PATCH', `/api/todos/${p.todo.id}`, { due }), 'todos') === undefined) info.revert();
      return;
    }
    if (await mutate(() => api('PATCH', `/api/events/${info.event.id}`, eventPayload(info.event))) === undefined) info.revert();
  },
  eventResize: async (info) => {
    if (await mutate(() => api('PATCH', `/api/events/${info.event.id}`, eventPayload(info.event))) === undefined) info.revert();
  },
  // A to-do (sidebar) or an inbox item dragged onto the calendar: give it that date/time.
  drop: async (info) => {
    const el = info.draggedEl as HTMLElement;
    const id = el.dataset.id;
    if (!id) return;
    const due = info.allDay ? fcYmd(info.date) : fcToIso(info.date);
    if (el.dataset.kind === 'inbox') await mutate(() => api('POST', `/api/inbox/${id}/promote`, { due }), 'all');
    else await mutate(() => api('PATCH', `/api/todos/${id}`, { due }), 'todos');
  },
});
store.fc = fc;
fc.render();
new ResizeObserver(() => fc.updateSize()).observe(calEl);

// ---------- connectivity & refresh ----------
function setOnline(on: boolean, _err?: ApiError) {
  store.online = on;
  syncDot.className = `sync-dot ${on ? 'on' : 'off'}`;
}

let version = 0;
async function poll(force = false) {
  try {
    const r = await api<{ version: number }>('GET', '/api/version');
    if (!store.online) setOnline(true);
    if (force || r.version !== version) {
      version = r.version;
      await refreshAll();
    }
  } catch (e) {
    if (e instanceof ApiError && e.kind !== 'http') setOnline(false, e);
  }
}

async function boot() {
  await applyWindowPrefs();
  try {
    await refreshAll();
    setOnline(true);
    // The app runs in a fixed timezone (default UTC+8), not the computer's; keep the server in step.
    const s = await api<Settings>('GET', '/api/settings');
    if (s.timezone !== TZ) await api('PUT', '/api/settings', { timezone: TZ });
    if (s.google.lastError) syncDot.classList.add('warn');
  } catch (e) {
    if (e instanceof ApiError) {
      setOnline(false, e);
      if (e.kind === 'config') void openSettings('connection');
    } else toast(String(e), 'error');
  }
  setInterval(() => void poll(), 20000);
  window.addEventListener('focus', () => void poll());
  startObsidianSync();
  // Roll the calendar over at midnight.
  setInterval(() => { if (document.visibilityState === 'visible') void loadTodos().catch(() => {}); }, 10 * 60000);
}
void boot().then(() => {
  // Browser-only development hook for screenshots: ?open=new|settings
  if (inTauri || !import.meta.env.DEV) return;
  const o = new URLSearchParams(location.search).get('open');
  if (o === 'new') openEventEditor({ start: new Date(Date.now() + 86400000), allDay: false });
  if (o === 'settings') void openSettings('ai');
  const ask = new URLSearchParams(location.search).get('ask');
  if (ask) {
    const box = document.querySelector('.chat-input') as HTMLTextAreaElement;
    box.value = ask;
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  }
});

document.addEventListener('keydown', (e) => {
  const tag = (e.target as HTMLElement).tagName;
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) || document.querySelector('.modal-back')) return;
  if (e.key === 'n') openEventEditor({});
  else if (e.key === 't') fc.today();
  else if (e.key === 'ArrowLeft') fc.prev();
  else if (e.key === 'ArrowRight') fc.next();
  else if (e.key === '/') { e.preventDefault(); (document.querySelector('.chat-input') as HTMLElement)?.focus(); }
});
