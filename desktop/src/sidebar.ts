import { Draggable } from '@fullcalendar/interaction';
import { api, type Todo } from './api';
import { t, lang } from './i18n';
import { store, mutate, onStore, toggleTodo } from './store';
import { openTodoEditor } from './editors';
import { h, icon, parseYmd, lineArt } from './ui';
import { burstFrom } from './fx';
import { zToday, zYmd, zFormat } from './tz';

function dueLabel(td: Todo): { text: string; cls: string } {
  if (!td.due) return { text: '', cls: '' };
  const today = zToday();
  const loc = lang === 'zh' ? 'zh-CN' : 'en-US';
  const ds = td.dueAllDay ? td.due : zYmd(td.due);
  const cls = !td.done && ds < today ? 'overdue' : ds === today ? 'today' : '';
  let text = ds === today ? t.today : new Intl.DateTimeFormat(loc, { month: 'short', day: 'numeric' }).format(parseYmd(ds));
  if (!td.dueAllDay) text += ' ' + zFormat(td.due, loc, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return { text, cls };
}

const seenIds = new Set<string>();

function todoItem(td: Todo) {
  const due = dueLabel(td);
  const steady = seenIds.has(td.id);
  seenIds.add(td.id);
  const toggle = (e: Event) => {
    e.stopPropagation();
    if (!td.done) burstFrom(e.currentTarget as Element);
    void toggleTodo(td.id);
  };
  return h('li', { class: `todo p${td.priority || 0} ${td.done ? 'done' : ''} ${steady ? 'steady' : ''}`, dataset: { id: td.id, title: td.title } },
    h('button', { class: 'tick', onclick: toggle }, td.done ? icon('check', 12) : null),
    h('div', { class: 'todo-main', onclick: () => openTodoEditor(td) },
      h('div', { class: 'todo-title' }, td.title),
      due.text ? h('div', { class: `todo-due ${due.cls}` }, due.text) : null),
    h('button', { class: 'icon-btn tiny del', onclick: () => mutate(() => api('DELETE', `/api/todos/${td.id}`), 'todos') }, icon('x', 12)),
  );
}

export function buildSidebar(): HTMLElement {
  const input = h('input', { class: 'input add-todo', placeholder: `+  ${t.addTodo}` });
  input.addEventListener('keydown', async (e) => {
    if (e.key !== 'Enter' || !input.value.trim()) return;
    const title = input.value.trim();
    input.value = '';
    await mutate(() => api('POST', '/api/todos', { title }), 'todos');
  });
  const list = h('div', { class: 'todo-list' });
  const cals = h('div', { class: 'cal-list' });
  const count = h('span', { class: 'count' });

  const group = (label: string, items: Todo[], cls = '') =>
    items.length ? h('div', { class: `todo-group ${cls}` }, h('div', { class: 'group-label' }, label), h('ul', {}, ...items.map(todoItem))) : null;

  const render = () => {
    const today = zToday();
    const open = store.todos.filter((x) => !x.done);
    const dayOf = (x: Todo) => (x.dueAllDay ? x.due! : zYmd(x.due!));
    const byPrio = (a: Todo, b: Todo) => b.priority - a.priority;
    const overdue = open.filter((x) => x.due && dayOf(x) < today);
    const todayL = open.filter((x) => x.due && dayOf(x) === today).sort(byPrio);
    const upcoming = open.filter((x) => x.due && dayOf(x) > today);
    const nodate = open.filter((x) => !x.due).sort((a, b) => b.priority - a.priority || a.sort - b.sort);
    const done = store.todos.filter((x) => x.done);
    count.textContent = open.length ? String(open.length) : '';
    const groups = [group(t.overdue, overdue, 'overdue'), group(t.today, todayL, 'today'), group(t.upcoming, upcoming), group(t.noDate, nodate), group(t.completed, done, 'done')]
      .filter(Boolean) as HTMLElement[];
    list.replaceChildren(...(open.length ? [] : [h('div', { class: 'empty' }, lineArt('cup'), h('span', {}, store.todos.length ? t.emptyDone : t.noTodos))]), ...groups);

    cals.replaceChildren(...store.calendars.map((c) =>
      h('label', { class: 'cal-item' },
        h('input', {
          type: 'checkbox', checked: c.visible, style: { accentColor: c.color },
          onchange: (e: Event) => mutate(() => api('PATCH', `/api/calendars/${c.id}`, { visible: (e.target as HTMLInputElement).checked }), 'all'),
        }),
        h('span', { class: 'dot', style: { background: c.color } }),
        h('span', { class: 'cal-name' }, c.name),
        c.readonly ? h('span', { class: 'muted tiny' }, t.readOnly) : null)));
  };
  onStore(render);
  render();

  // Drag to-dos onto the calendar to schedule them.
  new Draggable(list, {
    itemSelector: '.todo:not(.done)',
    eventData: (el) => ({ title: (el as HTMLElement).dataset.title, create: false, duration: '00:30' }),
  });

  let calsOpen = localStorage.getItem('pc.calsOpen') !== '0';
  const calsWrap = h('div', { class: `cal-section ${calsOpen ? 'open' : ''}` });
  const calsHead = h('button', {
    class: 'section-head',
    onclick: () => { calsOpen = !calsOpen; localStorage.setItem('pc.calsOpen', calsOpen ? '1' : '0'); calsWrap.classList.toggle('open', calsOpen); },
  }, t.calendars, icon('chevDown', 14));
  calsWrap.append(calsHead, cals);

  return h('aside', { class: 'sidebar' },
    h('div', { class: 'side-head' }, h('h4', {}, t.todos), count),
    input, list, calsWrap);
}
