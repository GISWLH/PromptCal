// Inbox pane: quick capture for uncommitted thoughts, articles and things to process later.
import { Draggable } from '@fullcalendar/interaction';
import { api, openUrl, type InboxItem } from './api';
import { t, lang } from './i18n';
import { store, mutate, onStore, loadInbox, toggleInbox } from './store';
import { burstFrom } from './fx';
import { h, icon, lineArt } from './ui';
import { showInboxCard, hideCard } from './hovercard';
import { MAX_IMAGES, clipboardHasImages, extractImagesFromClipboard, type AttachedImage } from './images';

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

const HAS_LINK = /https?:\/\/\S/;
/** Last digest state seen per item, so a freshly summarized line can flash once. */
const lastDigest = new Map<string, string | undefined>();
const summarize = (x: InboxItem) => mutate(() => api('POST', `/api/inbox/${x.id}/digest`, { lang }), 'inbox');

/** "[title](url) — gist" or "🖼 title — gist": the gist is shown as a quieter second line. */
function splitGist(s: string, isImage = false): [string, string] {
  const link = /\[[^\]]*\]\(https?:\/\/[^)\s]+\)/.exec(s);
  if (link) {
    const i = s.indexOf(' — ', link.index + link[0].length);
    return i >= 0 ? [s.slice(0, i), s.slice(i + 3).trim()] : [s, ''];
  }
  if (isImage || s.startsWith('🖼')) {
    const i = s.indexOf(' — ');
    return i >= 0 ? [s.slice(0, i), s.slice(i + 3).trim()] : [s, ''];
  }
  return [s, ''];
}

const seenIds = new Set<string>();

function item(x: InboxItem) {
  const d = x.meta?.digest;
  const isImage = x.meta?.kind === 'image' || x.text.startsWith('🖼');
  const [head, gist] = splitGist(x.text, isImage);
  const steady = seenIds.has(x.id);
  seenIds.add(x.id);
  const text = h('div', { class: 'inbox-text' }, ...richText(head),
    gist ? h('span', { class: 'inbox-gist' }, gist) : null,
    d === 'pending' ? h('span', { class: 'inbox-reading' }, h('span', { class: 'spin' }), t.reading) : null,
    d === 'failed' ? h('button', {
      class: 'inbox-warn', title: `${t.readFailed}: ${x.meta?.error || ''}${x.meta?.hint ? `\n${x.meta.hint}` : ''}\n${t.retry} ↻`,
      onclick: (e: Event) => { e.stopPropagation(); void summarize(x); },
    }, icon('alert', 12)) : null);
  const canSummarize = !x.done && d !== 'pending' && HAS_LINK.test(x.text);
  const row = h('li', { class: `inbox-item ${x.done ? 'done' : ''} ${d === 'pending' ? 'reading' : ''} ${steady ? 'steady' : ''}`, dataset: { kind: 'inbox', id: x.id, title: x.text } },
    h('button', { class: 'tick', onclick: (e: Event) => { e.stopPropagation(); if (!x.done) burstFrom(e.currentTarget as Element, 10); void toggleInbox(x.id); } }, x.done ? icon('check', 12) : null),
    text,
    h('div', { class: 'inbox-acts' },
      canSummarize ? h('button', { class: 'icon-btn tiny', title: t.summarize, onclick: () => void summarize(x) }, icon('sparkle', 12)) : null,
      x.done ? null : h('button', { class: 'icon-btn tiny', onclick: () => mutate(() => api('POST', `/api/inbox/${x.id}/promote`, {}), 'all') }, icon('toTodo', 12)),
      h('button', { class: 'icon-btn tiny', onclick: () => mutate(() => api('DELETE', `/api/inbox/${x.id}`), 'inbox') }, icon('x', 12))),
  );
  if (lastDigest.get(x.id) === 'pending' && d === 'done') row.classList.add('flash');
  lastDigest.set(x.id, d);
  // Summarized links show their key points on hover.
  if (d === 'done' && x.meta?.points?.length) {
    row.addEventListener('mouseenter', () => showInboxCard(row, x));
    row.addEventListener('mouseleave', hideCard);
    row.addEventListener('mousedown', hideCard);
  }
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
  const imgBar = h('div', { class: 'inbox-img-bar', hidden: true });
  let inboxImages: AttachedImage[] = [];

  const submitInbox = async () => {
    const text = input.value.trim();
    if (!text && !inboxImages.length) return;
    const imgs = inboxImages.map((x) => x.dataUrl);
    input.value = '';
    input.style.height = 'auto';
    inboxImages = [];
    renderImgBar();
    await mutate(() => api('POST', '/api/inbox', imgs.length ? { text, images: imgs, lang } : { text, lang }), 'inbox');
  };

  const renderImgBar = () => {
    imgBar.hidden = inboxImages.length === 0;
    if (!inboxImages.length) { imgBar.replaceChildren(); return; }
    imgBar.replaceChildren(
      h('div', { class: 'inbox-thumbs' }, ...inboxImages.map((img) => h('img', { src: img.thumbUrl, class: 'inbox-thumb', alt: 'attached' }))),
      h('div', { class: 'inbox-img-acts' },
        h('button', { type: 'button', class: 'btn small primary', onclick: () => void submitInbox() }, t.saveImageInbox),
        h('button', {
          type: 'button', class: 'btn small',
          onclick: () => {
            const imgs = inboxImages.slice();
            const text = input.value.trim();
            inboxImages = [];
            input.value = '';
            input.style.height = 'auto';
            renderImgBar();
            window.dispatchEvent(new CustomEvent('pc:attach-images', { detail: { images: imgs, text } }));
          },
        }, icon('sparkle', 11), t.toAiSchedule),
        h('button', {
          type: 'button', class: 'icon-btn tiny', title: t.cancel,
          onclick: () => { inboxImages = []; renderImgBar(); },
        }, icon('x', 11))));
  };

  input.addEventListener('keydown', async (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    e.preventDefault();
    await submitInbox();
  });
  input.addEventListener('paste', (e) => {
    const hasImg = clipboardHasImages(e);
    const hasText = Boolean(e.clipboardData?.getData('text/plain')?.trim());
    if (hasImg || !hasText) {
      if (hasImg) e.preventDefault();
      void extractImagesFromClipboard(e).then((imgs) => {
        if (!imgs.length) return;
        inboxImages = [...inboxImages, ...imgs].slice(0, MAX_IMAGES);
        renderImgBar();
      });
    }
  });
  // Pasting a link captures it immediately.
  input.addEventListener('input', () => { input.style.height = 'auto'; input.style.height = Math.min(90, input.scrollHeight) + 'px'; });

  const list = h('ul', { class: 'inbox-list' });
  const count = h('span', { class: 'count' });
  // While the server is reading links, check back every few seconds instead of waiting for the 20 s poll.
  let watch: ReturnType<typeof setTimeout> | undefined;
  const watchPending = () => {
    clearTimeout(watch);
    if (store.inbox.some((x) => x.meta?.digest === 'pending')) watch = setTimeout(() => void loadInbox().catch(() => {}), 2500);
  };
  const render = () => {
    watchPending();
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
    input, imgBar, list);
}
