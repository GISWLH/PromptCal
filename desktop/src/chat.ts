import { api, ApiError, openUrl } from './api';
import { t } from './i18n';
import { refreshAll } from './store';
import { h, icon, escapeHtml, modal } from './ui';
import { TZ } from './tz';
import { MAX_IMAGES, clipboardHasImages, extractImagesFromClipboard, pickImageFiles, type AttachedImage } from './images';

interface Msg { role: 'user' | 'assistant'; content: string; images?: string[]; thumbs?: string[]; actions?: { summary: string; ok: boolean }[]; error?: boolean }
interface Step { tool: string; detail: string; state: 'run' | 'ok' | 'fail' }
interface AgentResult { reply: string; actions: { summary: string; ok: boolean }[] }

const KEY = 'pc.chat';
let history: Msg[] = (() => {
  try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; }
})();
function persist() {
  const recent = history.slice(-40);
  const imgIdxs: number[] = [];
  recent.forEach((m, i) => { if (m.thumbs?.length) imgIdxs.push(i); });
  const keepThumbs = new Set(imgIdxs.slice(-12));
  const slim = recent.map((m, i) => {
    const copy: Msg = { role: m.role, content: m.content, ...(m.actions ? { actions: m.actions } : {}), ...(m.error ? { error: m.error } : {}) };
    if (keepThumbs.has(i) && m.thumbs?.length) copy.thumbs = m.thumbs;
    return copy;
  });
  try {
    localStorage.setItem(KEY, JSON.stringify(slim));
  } catch {
    try {
      localStorage.setItem(KEY, JSON.stringify(slim.map(({ thumbs: _t, ...rest }) => rest)));
    } catch { /* ignore storage quota errors */ }
  }
}

function previewImage(src: string) {
  modal(t.imagePreview, h('div', { class: 'img-preview-wrap' }, h('img', { src, class: 'img-preview' })));
}

const shortUrl = (u: string) => { try { const x = new URL(u.replace(/&amp;/g, '&')); return x.hostname.replace(/^www\./, '') + (x.pathname.length > 1 ? '/…' : ''); } catch { return u; } };
const anchor = (url: string, label: string) => `<a class="link" href="${url}" data-url="${url}">${label}</a>`;

/** Inline markdown on already-escaped text: code, bold, [label](url) and bare links. */
function inline(x: string): string {
  return x.replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, label: string, url: string) => anchor(url, label))
    .replace(/(^|[\s(（:：])(https?:\/\/[^\s<（）]+[^\s<.,;:!?。，；：！？（）)])/g, (_, pre: string, url: string) => pre + anchor(url, shortUrl(url)));
}

const cells = (row: string) => row.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());

/** A small, safe markdown subset for assistant replies: paragraphs, lists, headings, tables, links. */
function md(s: string): string {
  const lines = escapeHtml(s).split('\n');
  const out: string[] = [];
  let inList = false;
  const endList = () => { if (inList) { out.push('</ul>'); inList = false; } };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^\s*\|.*\|\s*$/.test(l)) {
      endList();
      const rows: string[][] = [];
      let head = false;
      for (; i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i]); i++) {
        if (/^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(lines[i])) { head = rows.length === 1; continue; }
        rows.push(cells(lines[i]));
      }
      i--;
      out.push(`<table class="md-table">${rows.map((r, n) => `<tr>${r.map((c) => (head && n === 0 ? `<th>${inline(c)}</th>` : `<td>${inline(c)}</td>`)).join('')}</tr>`).join('')}</table>`);
      continue;
    }
    const hd = /^\s*#{1,4}\s+(.*)$/.exec(l);
    if (hd) { endList(); out.push(`<p class="md-h">${inline(hd[1])}</p>`); continue; }
    const m = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/.exec(l);
    if (m) { if (!inList) { out.push('<ul>'); inList = true; } out.push(`<li>${inline(m[1])}</li>`); continue; }
    endList();
    out.push(l.trim() ? `<p>${inline(l)}</p>` : '');
  }
  endList();
  return out.join('');
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const stepLabel = (s: Step) => (t.steps as Record<string, string>)[s.tool] || s.tool;

export function buildChat(): HTMLElement {
  let open = localStorage.getItem('pc.chatOpen') !== '0';
  let busy = false;
  let pending: AttachedImage[] = [];
  let steps: Step[] = [];
  let started = 0;
  let ticker: ReturnType<typeof setInterval> | undefined;
  const log = h('div', { class: 'chat-log' });
  const imgStrip = h('div', { class: 'chat-imgs', hidden: true });
  const input = h('textarea', { class: 'chat-input', rows: 1, placeholder: t.chatPlaceholder });
  const imgBtn = h('button', { type: 'button', class: 'icon-btn img-btn', title: t.attachImage }, icon('image', 15));
  const sendBtn = h('button', { class: 'send-btn' }, icon('send', 15));
  const toggleBtn = h('button', { class: 'icon-btn ghosty' }, icon(open ? 'chevDown' : 'chevUp'));
  const clearBtn = h('button', { class: 'icon-btn ghosty' }, icon('trash', 14));
  const dock = h('section', { class: `chat ${open ? 'open' : ''}` });
  const progress = h('div', { class: 'msg-row assistant' });

  const renderPending = () => {
    imgStrip.hidden = pending.length === 0;
    input.placeholder = pending.length ? t.chatImagePh : t.chatPlaceholder;
    imgStrip.replaceChildren(...pending.map((img, i) =>
      h('div', { class: 'chat-thumb' },
        h('img', { src: img.thumbUrl, alt: 'attachment', onclick: () => previewImage(img.dataUrl) }),
        h('button', {
          type: 'button', class: 'thumb-del', title: t.delete,
          onclick: (e: Event) => { e.stopPropagation(); pending.splice(i, 1); renderPending(); },
        }, icon('x', 10)))));
  };

  const addPending = (imgs: AttachedImage[]) => {
    if (!imgs.length) return;
    pending = [...pending, ...imgs].slice(0, MAX_IMAGES);
    if (!open) setOpen(true);
    renderPending();
    input.focus();
  };

  const renderProgress = () => {
    const secs = Math.max(0, Math.floor((Date.now() - started) / 1000));
    const cur = steps.length ? steps[steps.length - 1] : { tool: 'think', detail: '', state: 'run' as const };
    const done = steps.slice(0, -1).filter((s) => s.tool !== 'think');
    progress.replaceChildren(h('div', { class: 'progress' },
      ...done.map((s) => h('div', { class: `pstep ${s.state}` }, icon(s.state === 'fail' ? 'x' : 'check', 11),
        h('span', {}, stepLabel(s)), s.detail ? h('span', { class: 'pdetail' }, s.detail) : null)),
      h('div', { class: 'pstep cur' }, h('span', { class: 'spin' }),
        h('span', {}, stepLabel(cur)), cur.detail ? h('span', { class: 'pdetail' }, cur.detail) : null,
        h('span', { class: 'ptime' }, `${steps.filter((s) => s.tool !== 'think').length ? `${t.stepN.replace('{n}', String(steps.filter((s) => s.tool !== 'think').length))} · ` : ''}${secs}s`)),
      h('div', { class: 'pbar' }, h('i'))));
  };

  const render = () => {
    log.replaceChildren();
    for (const m of history) {
      const bubble = h('div', { class: `msg ${m.role} ${m.error ? 'error' : ''}` });
      if (m.role === 'assistant') {
        bubble.innerHTML = md(m.content);
      } else {
        const displayImgs = m.thumbs?.length ? m.thumbs : m.images;
        if (displayImgs?.length) {
          bubble.appendChild(h('div', { class: 'msg-imgs' }, ...displayImgs.map((src, i) =>
            h('img', {
              src, class: 'msg-img', alt: 'attached',
              onclick: () => previewImage(m.images?.[i] || src),
            }))));
        }
        if (m.content) bubble.appendChild(h('div', {}, m.content));
      }
      const row = h('div', { class: `msg-row ${m.role}` }, bubble);
      if (m.actions?.length) row.appendChild(h('div', { class: 'actions' }, ...m.actions.map((a) =>
        h('span', { class: `action ${a.ok ? '' : 'fail'}` }, icon(a.ok ? 'check' : 'x', 11), a.summary))));
      log.appendChild(row);
    }
    if (busy) { renderProgress(); log.appendChild(progress); }
    dock.classList.toggle('has-log', log.childElementCount > 0);
    log.scrollTop = log.scrollHeight;
  };

  const autosize = () => { input.style.height = 'auto'; input.style.height = Math.min(120, input.scrollHeight) + 'px'; };

  /** Runs the agent as a background job and streams its steps; falls back to the blocking endpoint on old servers. */
  async function runAgent(body: unknown): Promise<AgentResult> {
    let id: string;
    try {
      id = (await api<{ id: string }>('POST', '/api/agent/jobs', body)).id;
    } catch (e) {
      if (e instanceof ApiError && e.kind === 'http' && /not found/i.test(e.message)) return api<AgentResult>('POST', '/api/agent/chat', body);
      throw e;
    }
    for (;;) {
      await sleep(450);
      const j = await api<AgentResult & { status: string; steps: Step[]; error?: string }>('GET', `/api/agent/jobs/${id}`);
      if (JSON.stringify(j.steps) !== JSON.stringify(steps)) { steps = j.steps || []; renderProgress(); log.scrollTop = log.scrollHeight; }
      if (j.status === 'done') return j;
      if (j.status === 'error') throw new ApiError('http', j.error || 'Agent failed');
    }
  }

  async function send() {
    const text = input.value.trim();
    if ((!text && !pending.length) || busy) return;
    if (!open) setOpen(true);
    const sentImgs = pending.slice();
    pending = [];
    renderPending();
    input.value = '';
    autosize();
    history.push({
      role: 'user',
      content: text,
      ...(sentImgs.length ? { images: sentImgs.map((x) => x.dataUrl), thumbs: sentImgs.map((x) => x.thumbUrl) } : {}),
    });
    busy = true;
    steps = [];
    started = Date.now();
    sendBtn.disabled = true;
    dock.classList.add('busy');
    ticker = setInterval(renderProgress, 1000);
    render();
    try {
      const r = await runAgent({
        messages: history.filter((m) => !m.error).slice(-16).map(({ role, content, images }) => ({
          role, content, ...(images?.length ? { images } : {}),
        })),
        timezone: TZ,
      });
      history.push({ role: 'assistant', content: r.reply || '✓', actions: r.actions });
      if (r.actions?.length) void refreshAll();
    } catch (e) {
      history.push({ role: 'assistant', content: e instanceof ApiError ? e.message : String(e), error: true });
    } finally {
      busy = false;
      clearInterval(ticker);
      dock.classList.remove('busy');
      sendBtn.disabled = false;
      persist();
      render();
      input.focus();
    }
  }

  function setOpen(v: boolean) {
    open = v;
    localStorage.setItem('pc.chatOpen', v ? '1' : '0');
    dock.classList.toggle('open', v);
    toggleBtn.replaceChildren(icon(v ? 'chevDown' : 'chevUp'));
    if (v) render();
  }

  // Links in replies open in the system browser; the webview never navigates away.
  log.addEventListener('click', (e) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>('a[data-url]');
    if (!a) return;
    e.preventDefault();
    void openUrl(a.dataset.url!);
  });
  input.addEventListener('input', autosize);
  input.addEventListener('paste', (e) => {
    const hasImg = clipboardHasImages(e);
    const hasText = Boolean(e.clipboardData?.getData('text/plain')?.trim());
    if (hasImg || !hasText) {
      if (hasImg) e.preventDefault();
      void extractImagesFromClipboard(e).then((imgs) => {
        if (imgs.length) addPending(imgs);
      });
    }
  });
  imgBtn.addEventListener('click', () => {
    void pickImageFiles().then((imgs) => { if (imgs.length) addPending(imgs); });
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); void send(); }
  });
  input.addEventListener('focus', () => { if (!open) setOpen(true); });
  sendBtn.addEventListener('click', () => void send());
  toggleBtn.addEventListener('click', () => setOpen(!open));
  window.addEventListener('pc:toggle-chat', () => { dock.classList.toggle('hidden'); if (!dock.classList.contains('hidden')) input.focus(); });
  window.addEventListener('pc:attach-images', (ev: Event) => {
    const detail = (ev as CustomEvent<{ images: AttachedImage[]; text?: string; autoSend?: boolean }>).detail;
    if (!detail?.images?.length) return;
    dock.classList.remove('hidden');
    if (detail.text) {
      input.value = input.value.trim() ? `${input.value.trim()} ${detail.text}` : detail.text;
      autosize();
    }
    addPending(detail.images);
    if (detail.autoSend) void send();
  });
  clearBtn.addEventListener('click', () => { history = []; pending = []; renderPending(); persist(); render(); });

  dock.append(
    log,
    imgStrip,
    h('div', { class: 'chat-bar' },
      h('span', { class: 'ai-badge' }, icon('sparkle', 14)),
      input, imgBtn, clearBtn, toggleBtn, sendBtn, h('i', { class: 'chat-glow' })),
  );
  renderPending();
  render();
  return dock;
}
