import { api, ApiError, openUrl } from './api';
import { t } from './i18n';
import { refreshAll } from './store';
import { h, icon, escapeHtml } from './ui';
import { TZ } from './tz';

interface Msg { role: 'user' | 'assistant'; content: string; actions?: { summary: string; ok: boolean }[]; error?: boolean }
interface Step { tool: string; detail: string; state: 'run' | 'ok' | 'fail' }
interface AgentResult { reply: string; actions: { summary: string; ok: boolean }[] }

const KEY = 'pc.chat';
let history: Msg[] = JSON.parse(localStorage.getItem(KEY) || '[]');
const persist = () => localStorage.setItem(KEY, JSON.stringify(history.slice(-40)));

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
  let steps: Step[] = [];
  let started = 0;
  let ticker: ReturnType<typeof setInterval> | undefined;
  const log = h('div', { class: 'chat-log' });
  const input = h('textarea', { class: 'chat-input', rows: 1, placeholder: t.chatPlaceholder });
  const sendBtn = h('button', { class: 'send-btn' }, icon('send', 15));
  const toggleBtn = h('button', { class: 'icon-btn ghosty' }, icon(open ? 'chevDown' : 'chevUp'));
  const clearBtn = h('button', { class: 'icon-btn ghosty' }, icon('trash', 14));
  const dock = h('section', { class: `chat ${open ? 'open' : ''}` });
  const progress = h('div', { class: 'msg-row assistant' });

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
      if (m.role === 'assistant') bubble.innerHTML = md(m.content);
      else bubble.textContent = m.content;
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
    if (!text || busy) return;
    if (!open) setOpen(true);
    input.value = '';
    autosize();
    history.push({ role: 'user', content: text });
    busy = true;
    steps = [];
    started = Date.now();
    sendBtn.disabled = true;
    dock.classList.add('busy');
    ticker = setInterval(renderProgress, 1000);
    render();
    try {
      const r = await runAgent({
        messages: history.filter((m) => !m.error).slice(-16).map(({ role, content }) => ({ role, content })),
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
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); void send(); }
  });
  input.addEventListener('focus', () => { if (!open) setOpen(true); });
  sendBtn.addEventListener('click', () => void send());
  toggleBtn.addEventListener('click', () => setOpen(!open));
  window.addEventListener('pc:toggle-chat', () => { dock.classList.toggle('hidden'); if (!dock.classList.contains('hidden')) input.focus(); });
  clearBtn.addEventListener('click', () => { history = []; persist(); render(); });

  dock.append(
    log,
    h('div', { class: 'chat-bar' },
      h('span', { class: 'ai-badge' }, icon('sparkle', 14)),
      input, clearBtn, toggleBtn, sendBtn, h('i', { class: 'chat-glow' })),
  );
  render();
  return dock;
}
