// Zhihu (知乎): columns, answers, questions and pins. Pins are public through the API; everything else sits
// behind an anti-bot wall that only a logged-in browser cookie gets past.
import { fetchJson, fetchText, SkillError } from './http.ts';
import { htmlToText, meta, titleTag } from './html.ts';
import type { ReadResult, Skill } from './types.ts';

const day = (sec: unknown) => (Number(sec) > 1e9 ? new Date(Number(sec) * 1000).toISOString().slice(0, 10) : undefined);
const LOGIN_HINT = 'Save a Zhihu login cookie in Settings → Skills, or paste the text into the chat';

type Kind = { type: 'article' | 'answer' | 'question' | 'pin'; id: string; qid?: string };

export function zhihuKind(u: URL): Kind | null {
  let m: RegExpExecArray | null;
  if (u.hostname === 'zhuanlan.zhihu.com' && (m = /^\/p\/(\d+)/.exec(u.pathname))) return { type: 'article', id: m[1] };
  if ((m = /^\/question\/(\d+)\/answers?\/(\d+)/.exec(u.pathname))) return { type: 'answer', id: m[2], qid: m[1] };
  if ((m = /^\/answer\/(\d+)/.exec(u.pathname))) return { type: 'answer', id: m[1] };
  if ((m = /^\/question\/(\d+)/.exec(u.pathname))) return { type: 'question', id: m[1] };
  if ((m = /^\/pin\/(\d+)/.exec(u.pathname))) return { type: 'pin', id: m[1] };
  return null;
}

/** Reads Zhihu's server-rendered state (<script id="js-initialData">) for the entity the URL points at. */
export function parseZhihuPage(html: string, url: string, k: Kind): ReadResult {
  const raw = /<script\b[^>]*\bid=["']js-initialData["'][^>]*>([\s\S]*?)<\/script>/i.exec(html)?.[1];
  let ents: any = {};
  try { ents = raw ? JSON.parse(raw).initialState?.entities || {} : {}; } catch { /* fall back to meta tags */ }
  const base = { skill: 'zhihu', url, site: '知乎' };
  if (k.type === 'article') {
    const a = ents.articles?.[k.id];
    if (a) return { ...base, title: a.title || '', author: a.author?.name, published: day(a.created), text: htmlToText(a.content || a.excerpt || '') };
  }
  if (k.type === 'answer') {
    const a = ents.answers?.[k.id];
    if (a) {
      const q = ents.questions?.[k.qid || a.question?.id] || a.question || {};
      return { ...base, title: q.title || '', author: a.author?.name, published: day(a.createdTime ?? a.created_time), text: htmlToText(a.content || a.excerpt || '') };
    }
  }
  if (k.type === 'question') {
    const q = ents.questions?.[k.id];
    if (q) {
      const answers = Object.values(ents.answers || {}).slice(0, 3) as any[];
      const parts = [htmlToText(q.detail || q.excerpt || ''),
        ...answers.map((a, i) => `## 回答 ${i + 1}${a.author?.name ? ` · ${a.author.name}` : ''}\n${htmlToText(a.content || a.excerpt || '').slice(0, 3000)}`)];
      return { ...base, title: q.title || '', text: parts.filter(Boolean).join('\n\n') };
    }
  }
  const title = meta(html, 'og:title') || titleTag(html).replace(/\s*-\s*知乎\s*$/, '');
  const text = meta(html, 'og:description') || meta(html, 'description');
  if (!title && !text) throw new SkillError('empty', 'Could not find the text on this Zhihu page');
  return { ...base, title, text };
}

async function readPin(id: string, url: string): Promise<ReadResult> {
  const r = await fetchJson<any>(`https://www.zhihu.com/api/v4/pins/${id}`, { headers: { Referer: 'https://www.zhihu.com/' } });
  const p = r.data;
  if (r.status === 404 || p?.is_deleted) throw new SkillError('not_found', 'This Zhihu pin was deleted');
  if (r.status >= 400 || !p) throw new SkillError('blocked', `Zhihu answered HTTP ${r.status}`);
  const body = (p.content || []).map((c: any) => (c.type === 'text' ? c.content : c.type === 'link' ? `<p>${c.title || ''} ${c.url || ''}</p>` : '')).join('\n')
    || p.content_html || '';
  const text = htmlToText(body.replace(/^([^<|]{1,80}) \| /, '<h2>$1</h2>'));
  const title = String(p.excerpt_title || '').split('|')[0].replace(/<[^>]+>/g, '').trim();
  return { skill: 'zhihu', url, site: '知乎想法', title, author: p.author?.name, published: day(p.created), text };
}

export const zhihu: Skill = {
  id: 'zhihu',
  name: { en: 'Zhihu', zh: '知乎' },
  desc: {
    en: 'Columns, answers, questions and pins. Pins are public; the rest needs your login cookie.',
    zh: '专栏、回答、问题与想法。想法无需登录，其余需要你的登录 cookie。',
  },
  login: 'required',
  cookieHelp: {
    en: 'Log in to zhihu.com in your browser → F12 → Network → reload → click the first www.zhihu.com request → copy the whole “Cookie” request header (it must contain z_c0).',
    zh: '在浏览器登录 zhihu.com → F12 → 网络(Network) → 刷新 → 点第一个 www.zhihu.com 请求 → 复制完整的 “Cookie” 请求头（需包含 z_c0）。',
  },
  match: (u) => /(^|\.)zhihu\.com$/.test(u.hostname),
  async read(url, ctx) {
    const u = new URL(url);
    // link.zhihu.com/?target=… is Zhihu's outbound redirect; the caller re-routes the target.
    const k = zhihuKind(u);
    if (!k) throw new SkillError('unsupported', 'This kind of Zhihu page is not supported (articles, answers, questions and pins are)');
    if (k.type === 'pin') return readPin(k.id, url);
    const r = await fetchText(url, { headers: { Referer: 'https://www.zhihu.com/', ...(ctx.cookie ? { Cookie: ctx.cookie } : {}) } });
    if (r.status === 404) throw new SkillError('not_found', 'Zhihu page not found');
    if (r.status === 401 || r.status === 403 || /zh-zse-ck|account\/unhuman|\/signin\?next/.test(r.body.slice(0, 3000)) || /\/signin/.test(new URL(r.url).pathname)) {
      throw ctx.cookie
        ? new SkillError('needs_login', 'Zhihu rejected the saved cookie (expired or flagged)', 'Copy a fresh cookie into Settings → Skills → Zhihu')
        : new SkillError('needs_login', 'Zhihu requires a login to read this', LOGIN_HINT);
    }
    if (r.status >= 400) throw new SkillError('blocked', `Zhihu answered HTTP ${r.status}`);
    return parseZhihuPage(r.body, url, k);
  },
};
