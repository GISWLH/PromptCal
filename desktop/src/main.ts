import { Calendar, type EventInput, type EventApi, type ViewApi } from '@fullcalendar/core';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import listPlugin from '@fullcalendar/list';
import multiMonthPlugin from '@fullcalendar/multimonth';
import interactionPlugin from '@fullcalendar/interaction';
import zhLocale from '@fullcalendar/core/locales/zh-cn';
import { getCurrentWindow } from '@tauri-apps/api/window';
import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import { api, ApiError, inTauri, openUrl, type CalEvent, type Settings } from './api';
import { t, lang } from './i18n';
import { store, loadCached, refreshAll, mutate, calById, loadTodos, toggleTodo, hasPendingMutations } from './store';
import { openEventEditor, openTodoEditor } from './editors';
import { buildSidebar } from './sidebar';
import { buildInbox } from './inbox';
import { startObsidianSync } from './obsidian';
import { buildChat } from './chat';
import { openSettings, applyWindowPrefs } from './settings';
import { prefs, applyAppearance, setPref, isDark, PALETTES } from './prefs';
import { art } from './art';
import { pageTurn, burstFrom, stagger } from './fx';
import { showCard, hideCard } from './hovercard';
import { buildNow } from './now';
import { openPalette, openShortcuts, setCommands, invalidateSearch } from './palette';
import { h, icon, toast } from './ui';
import { TZ, isoToFc, fcToIso, fcYmd, fcNow } from './tz';
import { clipboardHasImages, extractImagesFromClipboard, processImageSources } from './images';
import './styles.css';

applyAppearance();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyAppearance);
loadCached();

const VIEWS: [string, string][] = [['dayGridMonth', t.month], ['timeGridWeek', t.week], ['timeGridDay', t.day], ['listWeek', t.agenda], ['multiMonthYear', t.year]];
let view = localStorage.getItem('pc.view') || 'dayGridMonth';
let sidebarOpen = localStorage.getItem('pc.sidebar') !== '0';
let inboxOpen = localStorage.getItem('pc.inboxOpen') !== '0';
let focusMode = false;

// ---------- layout ----------
const titleEl = h('div', { class: 'title', 'data-tauri-drag-region': true });
const segInk = h('i', { class: 'seg-ink' });
const viewBtns = h('div', { class: 'seg' });
const syncDot = h('button', {
  type: 'button',
  class: 'sync-dot',
  onclick: async () => {
    if (!store.online) { void openSettings('connection'); return; }
    if (!lastGoogle?.connected || lastGoogle.lastError) { void openSettings('google'); return; }
    updateSyncDot({ ...lastGoogle, syncing: true });
    try {
      const r = await api<{ lastSync: string | null }>('POST', '/api/sync');
      updateSyncDot({ ...lastGoogle, syncing: false, lastSync: r.lastSync, lastError: null });
      await refreshAll();
      toast(`✓ Google ${t.sync}`);
    } catch (e) {
      updateSyncDot({ ...lastGoogle, syncing: false, lastError: e instanceof ApiError ? e.message : String(e) });
      toast(e instanceof ApiError ? e.message : String(e), 'error', 6000);
    }
  },
});

const win = inTauri ? getCurrentWindow() : null;
const header = h('header', { class: 'topbar', 'data-tauri-drag-region': true },
  titleEl,
  h('div', { class: 'nav' },
    h('button', { class: 'icon-btn round', title: '←', onclick: () => go('prev') }, icon('left')),
    h('button', { class: 'today-stamp', title: 'T', onclick: () => go('today') }, t.today),
    h('button', { class: 'icon-btn round', title: '→', onclick: () => go('next') }, icon('right'))),
  h('div', { class: 'spacer', 'data-tauri-drag-region': true }),
  buildNow(),
  viewBtns,
  h('div', { class: 'tools' },
    syncDot,
    h('button', { class: 'icon-btn', title: `${t.kbSearch} (Ctrl+K)`, onclick: () => openPalette() }, icon('search')),
    h('button', { class: 'icon-btn', title: `${t.inbox} (I)`, onclick: () => toggleInbox() }, icon('inbox')),
    h('button', { class: 'icon-btn', title: `${t.todos} (L)`, onclick: () => toggleSidebar() }, icon('list')),
    h('button', { class: 'icon-btn spin-hover', title: t.settings, onclick: () => void openSettings(store.online ? 'appearance' : 'connection') }, icon('gear')),
    inTauri ? h('button', { class: 'icon-btn', title: t.hide, onclick: () => void win?.hide() }, icon('minus')) : null),
);

const calEl = h('div', { class: 'cal' });
const main = h('main', { class: `body ${sidebarOpen ? '' : 'no-side'} ${inboxOpen ? '' : 'no-inbox'}` }, buildInbox(), h('div', { class: 'cal-wrap' }, calEl), buildSidebar());
const shell = h('div', { class: 'shell' }, header, main, buildChat(), h('div', { class: 'resize-grip' }));
const appEl = document.getElementById('app')!;
appEl.appendChild(shell);
art.mount(appEl);
requestAnimationFrame(() => document.documentElement.classList.add('ready'));

// Frameless window: resize from the bottom-right grip.
shell.querySelector('.resize-grip')!.addEventListener('mousedown', (e) => {
  e.preventDefault();
  void win?.startResizeDragging('SouthEast');
});

const relayout = () => setTimeout(() => store.fc?.updateSize(), 260);
function applyPanes() {
  main.classList.toggle('no-side', focusMode || !sidebarOpen);
  main.classList.toggle('no-inbox', focusMode || !inboxOpen);
  shell.classList.toggle('focus', focusMode);
  relayout();
}
function toggleSidebar() {
  sidebarOpen = !sidebarOpen;
  focusMode = false;
  localStorage.setItem('pc.sidebar', sidebarOpen ? '1' : '0');
  applyPanes();
}
function toggleInbox(force?: boolean) {
  inboxOpen = force ?? !inboxOpen;
  focusMode = false;
  localStorage.setItem('pc.inboxOpen', inboxOpen ? '1' : '0');
  applyPanes();
}
function toggleFocus() {
  focusMode = !focusMode;
  applyPanes();
  if (focusMode) toast(t.focusOn);
}
window.addEventListener('pc:show-inbox', () => { if (!inboxOpen || focusMode) toggleInbox(true); });

// Links never navigate the webview; they open in the system browser.
document.addEventListener('click', (e) => {
  const a = (e.target as HTMLElement).closest?.('a[href]') as HTMLAnchorElement | null;
  if (!a || !/^https?:/i.test(a.href)) return;
  e.preventDefault();
  void openUrl(a.href);
});

// ---------- view switcher with a sliding ink mark ----------
function placeInk() {
  const b = viewBtns.querySelector('button.active') as HTMLElement | null;
  if (!b) return;
  segInk.style.width = `${b.offsetWidth}px`;
  segInk.style.transform = `translateX(${b.offsetLeft}px)`;
}
viewBtns.replaceChildren(segInk, ...VIEWS.map(([v, label], i) =>
  h('button', { class: v === view ? 'active' : '', dataset: { v }, title: `${label} (${i + 1})`, onclick: () => setView(v) }, label)));
new ResizeObserver(placeInk).observe(viewBtns);
void document.fonts?.ready.then(placeInk);

function setView(v: string) {
  if (v === view) return;
  view = v;
  localStorage.setItem('pc.view', v);
  viewBtns.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.v === v));
  placeInk();
  pageTurn('swap', () => store.fc?.changeView(v), settled);
}

// ---------- page turns ----------
let settle: (() => void) | null = null;
const settled = () => new Promise<void>((r) => { settle = r; });
function go(where: 'prev' | 'next' | 'today') {
  const fcal = store.fc;
  if (!fcal) return;
  if (where === 'today') {
    const now = fcNow().slice(0, 10);
    const v = fcal.view;
    const inView = fcYmd(v.currentStart) <= now && now < fcYmd(v.currentEnd);
    if (inView) { titleEl.classList.remove('nudge'); void titleEl.offsetWidth; titleEl.classList.add('nudge'); return; }
    const dir = now < fcYmd(v.currentStart) ? 'prev' : 'next';
    pageTurn(dir, () => fcal.today(), settled);
    return;
  }
  pageTurn(where, () => (where === 'prev' ? fcal.prev() : fcal.next()), settled);
}

// ---------- the title: a big serif numeral with a stacked caption ----------
function isoWeek(d: Date) {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = x.getUTCDay() || 7;
  x.setUTCDate(x.getUTCDate() + 4 - day);
  return Math.ceil(((x.getTime() - Date.UTC(x.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7);
}
let titleKey = '';
function renderTitle(v: ViewApi) {
  const s = v.currentStart;
  const e = new Date(v.currentEnd.getTime() - 86400000);
  const L = lang === 'zh' ? 'zh-CN' : 'en-US';
  const f = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleDateString(L, { ...o, timeZone: 'UTC' });
  let big: string, top: string, bottom: string;
  if (v.type === 'dayGridMonth') { big = String(s.getUTCMonth() + 1).padStart(2, '0'); top = f(s, { month: 'long' }); bottom = String(s.getUTCFullYear()); }
  else if (v.type === 'timeGridDay') { big = String(s.getUTCDate()); top = f(s, { weekday: 'long' }); bottom = f(s, { year: 'numeric', month: 'long' }); }
  else if (v.type === 'multiMonthYear') { big = String(s.getUTCFullYear()); top = t.yearAll; bottom = ''; }
  else {
    big = `W${isoWeek(new Date(s.getTime() + 3 * 86400000))}`;
    top = s.getUTCMonth() === e.getUTCMonth() ? f(s, { month: 'long' }) : `${f(s, { month: 'short' })} – ${f(e, { month: 'short' })}`;
    bottom = lang === 'zh' ? `${s.getUTCDate()}–${e.getUTCDate()} 日 · ${e.getUTCFullYear()}` : `${s.getUTCDate()} – ${e.getUTCDate()}, ${e.getUTCFullYear()}`;
  }
  titleEl.title = v.title;
  const key = `${v.type}|${big}|${top}|${bottom}`;
  if (key === titleKey) return;
  titleKey = key;
  const squiggle = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  squiggle.setAttribute('class', 't-squiggle');
  squiggle.setAttribute('viewBox', '0 0 120 12');
  squiggle.setAttribute('preserveAspectRatio', 'none');
  squiggle.innerHTML = '<path pathLength="1" d="M2 7c10-5 18 4 28 0s18-5 28 0 18 4 28 0 18-5 32-1"/>';
  titleEl.replaceChildren(
    h('span', { class: 't-big' }, ...stagger(big, 'ch', 0, 45)),
    h('span', { class: 't-stack' }, h('span', { class: 't-top' }, top), bottom ? h('span', { class: 't-bottom' }, bottom) : null),
    squiggle);
}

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

/** A hand-drawn pen circle around today's date; it draws itself in. */
function penCircle() {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('class', 'pen-circle');
  s.setAttribute('viewBox', '0 0 40 34');
  s.innerHTML = '<path pathLength="1" d="M8 22C3 13 11 4 21 3.5 31 3 38 10 36.5 18 35 26 26 31 17.5 30.5 9 30 3.5 24 5 17 6 12 10 8.5 14 7"/>';
  return s;
}

const CACHE_KEY = `cache.events.${TZ}`;
let lastEvents: EventInput[] = JSON.parse(localStorage.getItem(CACHE_KEY) || '[]');
let mountIdx = 0;
let seenCalEventKeys = new Set<string>();
let lastTodoCheckPress = 0;

const fc = new Calendar(calEl, {
  plugins: [dayGridPlugin, timeGridPlugin, listPlugin, multiMonthPlugin, interactionPlugin],
  initialView: view,
  timeZone: 'UTC', // wall times in TZ are fed as UTC-coerced strings; see tz.ts
  now: fcNow,
  locale: lang === 'zh' ? zhLocale : 'en',
  headerToolbar: false,
  height: '100%',
  firstDay: prefs.weekStart,
  weekNumbers: prefs.weekNumbers,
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
    const dn = h('span', { class: 'dn' }, String(arg.date.getUTCDate()));
    if (arg.isToday) dn.appendChild(penCircle());
    return { domNodes: [h('div', { class: 'day-head' }, h('span', { class: 'wd' }, wd), dn)] };
  },
  dayCellContent: (arg) => {
    const text = lang === 'zh' ? arg.dayNumberText.replace('日', '') : arg.dayNumberText;
    if (!arg.isToday || arg.view.type.startsWith('timeGrid')) return text;
    return { domNodes: [h('span', { class: 'dn-today' }, text, penCircle())] };
  },
  scrollTime: '08:00:00',
  slotDuration: '00:30:00',
  eventTimeFormat: { hour: '2-digit', minute: '2-digit', hour12: false },
  slotLabelFormat: { hour: '2-digit', minute: '2-digit', hour12: false },
  multiMonthMaxColumns: 4,
  views: { listWeek: { listDayFormat: { weekday: 'long', month: 'short', day: 'numeric' }, listDaySideFormat: false } },
  datesSet: (arg) => {
    renderTitle(arg.view);
    mountIdx = 0;
    seenCalEventKeys.clear();
    settle?.();
    settle = null;
  },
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
          invalidateSearch();
          window.dispatchEvent(new Event('pc:now'));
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
    const box = h('button', {
      type: 'button',
      class: `todo-check ${td.done ? 'on' : ''}`,
      'aria-label': td.title,
      'aria-pressed': String(!!td.done),
    }, td.done ? icon('check', 10) : null);
    const absorbDown = (e: Event) => {
      lastTodoCheckPress = performance.now();
      e.preventDefault(); // prevents <a class="fc-event" tabindex="0"> from stealing :focus on press in WebKit
      e.stopPropagation(); // prevents FullCalendar PointerDragging from starting drag/click tracking
    };
    box.addEventListener('pointerdown', absorbDown);
    box.addEventListener('mousedown', absorbDown);
    box.addEventListener('touchstart', (e) => { lastTodoCheckPress = performance.now(); e.stopPropagation(); }, { passive: true });
    box.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      hideCard();
      if (!td.done) burstFrom(box, 12);
      void toggleTodo(td.id);
    });
    return { domNodes: [h('div', { class: 'todo-chip' }, box, h('span', { class: 'todo-chip-title' }, arg.event.title))] };
  },
  eventDidMount: (arg) => {
    const ev: CalEvent | undefined = arg.event.extendedProps.ev;
    if (ev) arg.el.style.setProperty('--ev', evColor(ev));
    const key = `${arg.event.id}|${arg.event.startStr}`;
    if (seenCalEventKeys.has(key)) {
      arg.el.classList.add('steady');
    } else {
      seenCalEventKeys.add(key);
      arg.el.style.setProperty('--d', `${Math.min(mountIdx++, 24) * 22}ms`);
    }
  },
  eventMouseEnter: (info) => showCard(info.el, info.event),
  eventMouseLeave: () => hideCard(),
  eventDragStart: () => hideCard(),
  eventResizeStart: () => hideCard(),
  select: (info) => {
    openEventEditor(info.allDay
      ? { startDate: fcYmd(info.start), endDate: fcYmd(info.end), allDay: true }
      : { start: new Date(fcToIso(info.start)), end: new Date(fcToIso(info.end)), allDay: false });
    fc.unselect();
  },
  eventClick: (info) => {
    info.jsEvent.preventDefault();
    if ((info.jsEvent.target as Element | null)?.closest?.('.todo-check') || performance.now() - lastTodoCheckPress < 350) return;
    hideCard();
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
    const je = info.jsEvent as MouseEvent;
    art.ripple(je.clientX, je.clientY, 2);
    const due = info.allDay ? fcYmd(info.date) : fcToIso(info.date);
    if (el.dataset.kind === 'inbox') await mutate(() => api('POST', `/api/inbox/${id}/promote`, { due }), 'all');
    else await mutate(() => api('PATCH', `/api/todos/${id}`, { due }), 'todos');
  },
});
store.fc = fc;
fc.render();
new ResizeObserver(() => fc.updateSize()).observe(calEl);

// ---------- commands (palette) ----------
const motionName = (m: string) => ({ full: t.motionFull, calm: t.motionCalm, off: t.motionOff } as Record<string, string>)[m];
const nextPalette = () => PALETTES[(PALETTES.indexOf(prefs.palette) + 1) % PALETTES.length];
setCommands(() => [
  { id: 'new', label: t.newEvent, icon: 'plus', keys: 'N', run: () => openEventEditor({}) },
  { id: 'today', label: t.cmdToday, icon: 'calendar', keys: 'T', run: () => go('today') },
  ...VIEWS.map(([v, label], i) => ({ id: `view-${v}`, label: t.cmdView.replace('{v}', label), icon: 'calendar' as const, keys: String(i + 1), run: () => setView(v) })),
  { id: 'inbox', label: t.cmdInbox, icon: 'inbox', keys: 'I', run: () => toggleInbox() },
  { id: 'todos', label: t.cmdTodos, icon: 'list', keys: 'L', run: () => toggleSidebar() },
  { id: 'focus', label: t.cmdFocus, icon: 'focus', keys: 'F', run: toggleFocus },
  {
    id: 'paste-img', label: t.pasteImageCmd, icon: 'image', keys: 'Ctrl+V',
    run: () => void extractImagesFromClipboard().then((imgs) => {
      if (!imgs.length) toast(t.noClipImage);
      else window.dispatchEvent(new CustomEvent('pc:attach-images', { detail: { images: imgs } }));
    }),
  },
  { id: 'chat', label: t.cmdChat, icon: 'chat', run: () => window.dispatchEvent(new Event('pc:toggle-chat')) },
  { id: 'theme', label: t.cmdTheme, icon: 'moon', run: () => setPref('pc.theme', isDark() ? 'light' : 'dark') },
  { id: 'palette', label: `${t.cmdPalette} · ${t.palettes[nextPalette()]}`, icon: 'palette', run: () => setPref('pc.palette', nextPalette()) },
  {
    id: 'motion', label: `${t.cmdMotion} · ${motionName(prefs.motion)}`, icon: 'wave',
    run: () => { const order = ['full', 'calm', 'off']; const next = order[(order.indexOf(prefs.motion) + 1) % 3]; setPref('pc.motion', next); toast(`${t.motion} · ${motionName(next)}`); },
  },
  { id: 'reshuffle', label: t.reshuffle, icon: 'shuffle', run: () => art.reshuffle() },
  { id: 'settings', label: t.cmdSettings, icon: 'gear', run: () => void openSettings('appearance') },
  { id: 'keys', label: t.cmdShortcuts, icon: 'keyboard', keys: '?', run: openShortcuts },
]);

// ---------- connectivity & refresh ----------
type GooglePoll = { connected: boolean; syncing: boolean; lastSync: string | null; lastError: string | null };
let lastGoogle: GooglePoll | null = null;
function updateSyncDot(g?: GooglePoll | null) {
  if (g !== undefined) lastGoogle = g;
  if (!store.online) {
    syncDot.className = 'sync-dot off';
    syncDot.title = t.offline;
    return;
  }
  if (lastGoogle?.lastError) {
    syncDot.className = 'sync-dot on warn';
    syncDot.title = `Google: ${lastGoogle.lastError}`;
  } else if (lastGoogle?.syncing) {
    syncDot.className = 'sync-dot on syncing';
    syncDot.title = `Google: ${t.sync}…`;
  } else if (lastGoogle?.connected) {
    syncDot.className = 'sync-dot on';
    syncDot.title = lastGoogle.lastSync
      ? `Google · ${t.lastSync} ${new Date(lastGoogle.lastSync).toLocaleTimeString()}`
      : `Google · ${t.connected}`;
  } else {
    syncDot.className = 'sync-dot on';
    syncDot.title = t.connected;
  }
}

function setOnline(on: boolean, _err?: ApiError) {
  store.online = on;
  updateSyncDot();
}

let version = 0;
let followUpTimer: ReturnType<typeof setTimeout> | null = null;
async function poll(force = false, poke = false) {
  if (!force && hasPendingMutations()) return;
  try {
    const r = await api<{ version: number; google?: GooglePoll }>('GET', poke ? '/api/version?poke=1' : '/api/version');
    if (!store.online) store.online = true;
    updateSyncDot(r.google ?? null);
    if (force || r.version !== version) {
      version = r.version;
      await refreshAll();
    }
    if (r.google?.syncing && !followUpTimer) {
      followUpTimer = setTimeout(() => { followUpTimer = null; void poll(false, false); }, 3000);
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
    updateSyncDot({ connected: s.google.connected, syncing: false, lastSync: s.google.lastSync, lastError: s.google.lastError });
    void poll(false, true);
  } catch (e) {
    if (e instanceof ApiError) {
      setOnline(false, e);
      if (e.kind === 'config') void openSettings('connection');
    } else toast(String(e), 'error');
  }
  setInterval(() => void poll(), 20000);
  window.addEventListener('focus', () => void poll(false, true));
  startObsidianSync();
  // Roll the calendar over at midnight.
  setInterval(() => { if (document.visibilityState === 'visible') void loadTodos().catch(() => {}); }, 10 * 60000);
}
void boot().then(() => {
  // Browser-only development hook for screenshots: ?open=new|settings|appearance|palette|keys
  if (inTauri || !import.meta.env.DEV) return;
  const q = new URLSearchParams(location.search);
  const o = q.get('open');
  if (o === 'new') openEventEditor({ start: new Date(Date.now() + 86400000), allDay: false });
  if (o === 'settings') void openSettings('ai');
  if (o === 'skills') void openSettings('skills');
  if (o === 'appearance') void openSettings('appearance');
  if (o === 'palette') openPalette(q.get('q') || '');
  if (o === 'keys') openShortcuts();
  const ask = q.get('ask');
  if (ask) {
    const box = document.querySelector('.chat-input') as HTMLTextAreaElement;
    box.value = ask;
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  }
});

document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); return; }
  const tag = (e.target as HTMLElement).tagName;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) && inTauri) {
    void extractImagesFromClipboard().then((imgs) => {
      if (imgs.length) window.dispatchEvent(new CustomEvent('pc:attach-images', { detail: { images: imgs } }));
    });
    return;
  }
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) || document.querySelector('.modal-back, .palette-back') || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key;
  if (k === 'n') openEventEditor({});
  else if (k === 't') go('today');
  else if (k === 'ArrowLeft') go('prev');
  else if (k === 'ArrowRight') go('next');
  else if (k === 'k') { e.preventDefault(); openPalette(); }
  else if (k === 'i') toggleInbox();
  else if (k === 'l') toggleSidebar();
  else if (k === 'f') toggleFocus();
  else if (k === '?') openShortcuts();
  else if (/^[1-5]$/.test(k)) setView(VIEWS[Number(k) - 1][0]);
  else if (k === '/') { e.preventDefault(); (document.querySelector('.chat-input') as HTMLElement)?.focus(); }
});

// Global image paste (when focus is on the calendar canvas instead of an input).
window.addEventListener('paste', (e) => {
  const target = e.target as HTMLElement | null;
  if (target?.closest('.chat-input, .inbox-add')) return;
  const tag = target?.tagName || '';
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;
  const hasImg = clipboardHasImages(e);
  if (!hasImg && e.clipboardData?.getData('text/plain')?.trim()) return;
  if (hasImg) e.preventDefault();
  void extractImagesFromClipboard(e).then((imgs) => {
    if (imgs.length) window.dispatchEvent(new CustomEvent('pc:attach-images', { detail: { images: imgs } }));
  });
});

// Drag & drop image files from Explorer / Finder directly onto PromptCal.
let dragDepth = 0;
const dropBadge = h('div', { class: 'drop-overlay', hidden: true }, icon('image', 22), h('span', {}, t.dropImageHint));
shell.appendChild(dropBadge);
const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types || []).includes('Files');
window.addEventListener('dragenter', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth++;
  shell.classList.add('drop-active');
  dropBadge.hidden = false;
});
window.addEventListener('dragover', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
});
window.addEventListener('dragleave', (e) => {
  if (!hasFiles(e)) return;
  dragDepth = Math.max(0, dragDepth - 1);
  if (!dragDepth) { shell.classList.remove('drop-active'); dropBadge.hidden = true; }
});
window.addEventListener('drop', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth = 0;
  shell.classList.remove('drop-active');
  dropBadge.hidden = true;
  const files = Array.from(e.dataTransfer?.files || []).filter((f) => f.type.startsWith('image/'));
  if (!files.length) return;
  void processImageSources(files).then((imgs) => {
    if (imgs.length) window.dispatchEvent(new CustomEvent('pc:attach-images', { detail: { images: imgs } }));
  });
});
