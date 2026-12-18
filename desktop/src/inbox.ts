// Inbox pane: quick capture for uncommitted thoughts, articles and things to process later.
import { Draggable } from '@fullcalendar/interaction';
import { api, openUrl, type InboxItem } from './api';
import { t } from './i18n';
import { store, mutate, onStore } from './store';
import { burstFrom } from './fx';
import { h, icon, lineArt } from './ui';

const LINK_RE = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)|(https?:\/\/[^\s<>()]+)/g;

/** Renders text with markdown links / bare URLs as clickable, compact links. */
function richText(s: string): Node[] {
  const out: Node[] = [];
  let last = 0;
  for (const m of s.matchAll(LINK_RE)) {
    if (m.index! > last) out.push(document.createTextNode(s.slice(last, m.index)));
    const url = m[2] || m[3];
    let label = m[1];
    if (!label) { try { const u = new URL(url); label = u.hostname.replace(/^www\./, '') + (u.pathname.length > 1 ? '/…' : ''); } catch { label = url; } }
    out.push(h('a', { class: 'link', href: url, onclick: (e: Event) => { e.preventDefault(); e.stopPropagation(); void openUrl(url); } }, label));
    last = m.index! + m[0].length;
  }
  if (last < s.length) out.push(document.createTextNode(s.slice(last)));
  return out;
}

function item(x: InboxItem) {
  const text = h('div', { class: 'inbox-text' }, ...richText(x.text));
  const row = h('li', { class: `inbox-item ${x.done ? 'done' : ''}`, dataset: { kind: 'inbox', id: x.id, title: x.text } },
    h('button', { class: 'tick', onclick: (e: Event) => { if (!x.done) burstFrom(e.currentTarget as Element, 10); void mutate(() => api('PATCH', `/api/inbox/${x.id}`, { done: !x.done }), 'inbox'); } }, x.done ? icon('check', 12) : null),
    text,
    h('div', { class: 'inbox-acts' },
      x.done ? null : h('button', { class: 'icon-btn tiny', onclick: () => mutate(() => api('POST', `/api/inbox/${x.id}/promote`, {}), 'all') }, icon('toTodo', 12)),
      h('button', { class: 'icon-btn tiny', onclick: () => mutate(() => api('DELETE', `/api/inbox/${x.id}`), 'inbox') }, icon('x', 12))),
  );
  // Double-click to edit in place.
  text.addEventListener('dblclick', () => {
    const ed = h('textarea', { class: 'inbox-edit', rows: 1 }, x.text) as HTMLTextAreaElement;
    let closed = false;
    const done = async (save: boolean) => {
      if (closed) return;
      closed = true;
      const v = ed.value.trim();
      if (save && v && v !== x.text) await mutate(() => api('PATCH', `/api/inbox/${x.id}`, { text: v }), 'inbox');
      else ed.replaceWith(text);
    };
    ed.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); void done(true); }
      if (e.key === 'Escape') void done(false);
    });
    ed.addEventListener('blur', () => void done(true));
    text.replaceWith(ed);
    ed.style.height = ed.scrollHeight + 'px';
    ed.focus();
  });
  return row;
}

export function buildInbox(): HTMLElement {
  const input = h('textarea', { class: 'input add-todo inbox-add', rows: 1, placeholder: `+  ${t.capturePh}` }) as HTMLTextAreaElement;
  input.addEventListener('keydown', async (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    await mutate(() => api('POST', '/api/inbox', { text }), 'inbox');
  });
  // Pasting a link captures it immediately.
  input.addEventListener('input', () => { input.style.height = 'auto'; input.style.height = Math.min(90, input.scrollHeight) + 'px'; });

  const list = h('ul', { class: 'inbox-list' });
  const count = h('span', { class: 'count' });
  const render = () => {
    const open = store.inbox.filter((x) => !x.done);
    const done = store.inbox.filter((x) => x.done).sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || '')).slice(0, 30);
    count.textContent = open.length ? String(open.length) : '';
    list.replaceChildren(...(open.length ? [] : [h('li', { class: 'empty' }, lineArt('plane'), h('span', {}, t.emptyInbox))]), ...open.map(item), ...(done.length ? [h('li', { class: 'inbox-sep' }), ...done.map(item)] : []));
  };
  onStore(render);
  render();

  // Drag an item onto the calendar to turn it into a scheduled to-do.
  new Draggable(list, {
    itemSelector: '.inbox-item:not(.done)',
    eventData: (el) => ({ title: (el as HTMLElement).dataset.title, create: false, duration: '00:30' }),
  });

  return h('aside', { class: 'inbox-pane' },
    h('div', { class: 'side-head' }, h('h4', {}, t.inbox), count),
    input, list);
}
