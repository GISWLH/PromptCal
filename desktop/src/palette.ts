// Command palette (Ctrl/⌘+K or K): search events, to-dos and the Inbox, jump to a date, run commands,
// or hand the text to the AI. Plus the keyboard-shortcut sheet.
import { api, type CalEvent, type Todo, type InboxItem } from './api';
import { t, lang } from './i18n';
import { store } from './store';
import { openEventEditor, openTodoEditor } from './editors';
import { h, icon, modal, type ICONS } from './ui';
import { zToday, zYmd, wallToIso, zFormat } from './tz';

export interface Command { id: string; label: string; icon: keyof typeof ICONS; keys?: string; run: () => void }
let provider: () => Command[] = () => [];
export const setCommands = (fn: () => Command[]) => { provider = fn; };

interface Item { label: string; meta?: string; keys?: string; icon?: keyof typeof ICONS; dot?: string; group: string; run: () => void; q?: string }

const loc = () => (lang === 'zh' ? 'zh-CN' : 'en-US');
const addDays = (ymd: string, n: number) => new Date(Date.parse(ymd + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const valid = (y: number, m: number, d: number) => {
  const x = new Date(Date.UTC(y, m - 1, d));
  return x.getUTCFullYear() === y && x.getUTCMonth() === m - 1 && x.getUTCDate() === d ? x.toISOString().slice(0, 10) : null;
};

/** "2027-01-05", "1/5", "1月5日", "3月", "明天", "tomorrow", "+10" → YYYY-MM-DD. */
export function parseDateQuery(raw: string): string | null {
  const q = raw.trim().toLowerCase();
  if (!q) return null;
  const today = zToday();
  const year = Number(today.slice(0, 4));
  const rel: Record<string, number> = { today: 0, '今天': 0, tomorrow: 1, '明天': 1, yesterday: -1, '昨天': -1, '后天': 2, '前天': -2, 'next week': 7, '下周': 7, 'last week': -7, '上周': -7 };
  if (q in rel) return addDays(today, rel[q]);
  let m = /^([+-])\s*(\d{1,3})\s*(d|天)?$/.exec(q);
  if (m) return addDays(today, (m[1] === '-' ? -1 : 1) * Number(m[2]));
  m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(q);
  if (m) return valid(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[-/.](\d{1,2})$/.exec(q);
  if (m) return valid(year, +m[1], +m[2]);
  m = /^(?:(\d{4})\s*年\s*)?(\d{1,2})\s*月\s*(?:(\d{1,2})\s*[日号]?)?$/.exec(q);
  if (m) return valid(m[1] ? +m[1] : year, +m[2], m[3] ? +m[3] : 1);
  return null;
}

function score(text: string, q: string): number {
  const s = text.toLowerCase();
  const i = s.indexOf(q);
  if (i >= 0) return 100 - Math.min(i, 50) + (i === 0 ? 20 : 0);
  let j = 0, gaps = 0, last = -1;
  for (let k = 0; k < s.length && j < q.length; k++) {
    if (s[k] === q[j]) { if (last >= 0 && k - last > 1) gaps++; last = k; j++; }
  }
  return j === q.length && q.length > 1 ? Math.max(1, 30 - gaps * 4) : 0;
}

function highlight(label: string, q: string): Node[] {
  if (!q) return [document.createTextNode(label)];
  const i = label.toLowerCase().indexOf(q);
  if (i < 0) return [document.createTextNode(label)];
  return [document.createTextNode(label.slice(0, i)), h('mark', {}, label.slice(i, i + q.length)), document.createTextNode(label.slice(i + q.length))];
}

let cache: { at: number; rows: CalEvent[] } | null = null;
async function searchPool(): Promise<CalEvent[]> {
  if (cache && Date.now() - cache.at < 120000) return cache.rows;
  const today = zToday();
  const rows = await api<CalEvent[]>('GET', `/api/events?from=${encodeURIComponent(wallToIso(addDays(today, -180), '00:00'))}&to=${encodeURIComponent(wallToIso(addDays(today, 365), '00:00'))}`);
  // Keep one occurrence per recurring series: the next upcoming one (or the latest past one).
  const now = new Date().toISOString();
  const best = new Map<string, CalEvent>();
  for (const e of rows) {
    const key = e.seriesId || e.recurringEventId || e.id;
    const cur = best.get(key);
    if (!cur) { best.set(key, e); continue; }
    const up = (x: CalEvent) => (x.allDay ? x.end > now.slice(0, 10) : x.end > now);
    if (up(e) && (!up(cur) || e.start < cur.start)) best.set(key, e);
    else if (!up(e) && !up(cur) && e.start > cur.start) best.set(key, e);
  }
  cache = { at: Date.now(), rows: [...best.values()] };
  return cache.rows;
}
export const invalidateSearch = () => { cache = null; };

function evWhen(e: CalEvent): string {
  const d = e.allDay ? e.start : zYmd(e.start);
  const date = new Date(d + 'T12:00:00Z').toLocaleDateString(loc(), { month: 'short', day: 'numeric', weekday: 'short', timeZone: 'UTC', year: d.slice(0, 4) !== zToday().slice(0, 4) ? 'numeric' : undefined });
  return e.allDay ? date : `${date} ${zFormat(e.start, loc(), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}`;
}

function goToEvent(e: CalEvent) {
  store.fc?.gotoDate(e.allDay ? e.start : zYmd(e.start));
  openEventEditor({ event: e });
}

function askAi(q: string) {
  const box = document.querySelector('.chat-input') as HTMLTextAreaElement | null;
  if (!box) return;
  box.value = q;
  box.focus();
  box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
}

export function openPalette(initial = '') {
  if (document.querySelector('.palette-back')) return;
  const back = h('div', { class: 'palette-back' });
  const input = h('input', { class: 'pal-input', placeholder: t.searchPh, value: initial, spellcheck: 'false' }) as HTMLInputElement;
  const list = h('div', { class: 'pal-list' });
  const foot = h('div', { class: 'pal-foot' },
    h('span', {}, h('kbd', {}, '↑'), h('kbd', {}, '↓'), t.hintMove), h('span', {}, h('kbd', {}, '↵'), t.hintOpen), h('span', {}, h('kbd', {}, 'esc'), t.hintClose));
  const box = h('div', { class: 'palette' }, h('div', { class: 'pal-head' }, icon('search', 16), input), list, foot);
  back.appendChild(box);
  document.body.appendChild(back);

  let items: Item[] = [];
  let active = 0;
  let pool: CalEvent[] | null = null;
  let loading = true;
  const close = () => { back.classList.add('out'); setTimeout(() => back.remove(), 170); };

  function compute(): Item[] {
    const q = input.value.trim().toLowerCase();
    const out: Item[] = [];
    const date = parseDateQuery(q);
    if (date) {
      const pretty = new Date(date + 'T12:00:00Z').toLocaleDateString(loc(), { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long', timeZone: 'UTC' });
      out.push({ group: t.goTo, label: t.goToDate.replace('{d}', pretty), icon: 'arrowGo', run: () => store.fc?.gotoDate(date) });
    }
    const cmds = provider()
      .map((c) => ({ c, s: q ? score(c.label, q) : 1 }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, q ? 5 : 7);
    for (const { c } of cmds) out.push({ group: t.commands, label: c.label, icon: c.icon, keys: c.keys, run: c.run });
    if (pool) {
      const today = new Date().toISOString();
      const evs = q
        ? pool.map((e) => ({ e, s: Math.max(score(e.title, q), score(e.location || '', q) * 0.6, score(e.description || '', q) * 0.4) })).filter((x) => x.s > 0)
          .sort((a, b) => b.s - a.s || (a.e.start > today ? 0 : 1) - (b.e.start > today ? 0 : 1) || a.e.start.localeCompare(b.e.start))
        : pool.filter((e) => (e.allDay ? e.end > zToday() : e.end > today)).sort((a, b) => a.start.localeCompare(b.start)).map((e) => ({ e, s: 1 }));
      for (const { e } of evs.slice(0, q ? 7 : 5)) {
        out.push({ group: t.eventsH, label: e.title || t.untitled, meta: evWhen(e), dot: e.color || store.calendars.find((c) => c.id === e.calendarId)?.color || 'var(--accent)', run: () => goToEvent(e) });
      }
    }
    if (q) {
      const tds = store.todos.map((x: Todo) => ({ x, s: score(x.title, q) })).filter((r) => r.s > 0).sort((a, b) => b.s - a.s).slice(0, 4);
      for (const { x } of tds) out.push({ group: t.todos, label: x.title, icon: x.done ? 'check' : 'list', meta: x.due ? (x.dueAllDay ? x.due : zYmd(x.due)) : '', run: () => openTodoEditor(x) });
      const ibx = store.inbox.filter((x) => !x.done).map((x: InboxItem) => ({ x, s: score(x.text, q) })).filter((r) => r.s > 0).sort((a, b) => b.s - a.s).slice(0, 3);
      for (const { x } of ibx) out.push({ group: t.inbox, label: x.text, icon: 'inbox', run: () => flashInbox(x.id) });
      out.push({ group: 'AI', label: t.askAi.replace('{q}', input.value.trim()), icon: 'sparkle', run: () => askAi(input.value.trim()) });
    }
    return out;
  }

  function render() {
    const q = input.value.trim().toLowerCase();
    items = compute();
    active = Math.min(active, Math.max(0, items.length - 1));
    const nodes: Node[] = [];
    let group = '';
    items.forEach((it, i) => {
      if (it.group !== group) { group = it.group; nodes.push(h('div', { class: 'pal-group' }, group)); }
      const row = h('div', { class: `pal-item ${i === active ? 'on' : ''}`, style: { animationDelay: `${Math.min(i, 10) * 18}ms` } },
        it.dot ? h('span', { class: 'pal-dot', style: { background: it.dot } }) : icon(it.icon || 'right', 14),
        h('span', { class: 'pal-label' }, ...highlight(it.label, q)),
        it.meta ? h('span', { class: 'pal-meta' }, it.meta) : null,
        it.keys ? h('kbd', {}, it.keys) : null);
      row.addEventListener('mousemove', () => { if (active !== i) { active = i; paintActive(); } });
      row.addEventListener('click', () => choose(i));
      nodes.push(row);
    });
    if (!items.length) nodes.push(h('div', { class: 'pal-empty' }, loading ? t.searching : t.noResults));
    else if (loading && q) nodes.push(h('div', { class: 'pal-empty small' }, t.searching));
    list.replaceChildren(...nodes);
  }

  function paintActive() {
    list.querySelectorAll('.pal-item').forEach((el, i) => el.classList.toggle('on', i === active));
    (list.querySelectorAll('.pal-item')[active] as HTMLElement | undefined)?.scrollIntoView({ block: 'nearest' });
  }

  function choose(i: number) {
    const it = items[i];
    if (!it) return;
    close();
    setTimeout(it.run, 20);
  }

  input.addEventListener('input', () => { active = 0; render(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); active = (active + 1) % Math.max(1, items.length); paintActive(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); active = (active - 1 + items.length) % Math.max(1, items.length); paintActive(); }
    else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); choose(active); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
  });
  back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });

  render();
  setTimeout(() => { input.focus(); input.select(); }, 20);
  searchPool().then((rows) => { pool = rows; }).catch(() => { pool = []; }).finally(() => { loading = false; if (back.isConnected) render(); });
}

/** Scroll an Inbox item into view and make it glow. */
function flashInbox(id: string) {
  window.dispatchEvent(new CustomEvent('pc:show-inbox'));
  setTimeout(() => {
    const el = document.querySelector(`.inbox-item[data-id="${CSS.escape(id)}"]`) as HTMLElement | null;
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.remove('flash');
    void el.offsetWidth;
    el.classList.add('flash');
  }, 260);
}

export function openShortcuts() {
  const mod = /mac/i.test(navigator.platform) ? '⌘' : 'Ctrl';
  const rows: [string[], string][] = [
    [['N'], t.newEvent], [['T'], t.today], [['←', '→'], t.kbNav], [['1', '–', '5'], t.kbViews],
    [[mod, 'K'], t.kbSearch], [['K'], t.kbSearch], [['/'], t.kbAsk], [['I'], t.cmdInbox], [['L'], t.cmdTodos],
    [['F'], t.cmdFocus], [['?'], t.kbHelp], [['Esc'], t.kbEsc],
  ];
  modal(t.cmdShortcuts, h('div', { class: 'keys' }, ...rows.map(([k, d]) =>
    h('div', { class: 'key-row' }, h('span', { class: 'key-cap' }, ...k.map((x) => (x === '–' ? h('span', { class: 'muted' }, '–') : h('kbd', {}, x)))), h('span', {}, d)))), [], 'small keys-modal');
}
