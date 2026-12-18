// Xiaohongshu / RedNote (小红书) notes. The web page embeds the note in window.__INITIAL_STATE__; without a login
// cookie it is usually only served for fresh share links (xhslink.com or ?xsec_token=…).
import { fetchText, SkillError } from './http.ts';
import { meta, titleTag } from './html.ts';
import type { ReadResult, Skill } from './types.ts';

const LOGIN_HINT = 'Use a fresh share link, save a Xiaohongshu login cookie in Settings → Skills, or paste the note text into the chat';

export function xhsNoteId(u: URL): string | null {
  return /\/(?:explore|discovery\/item|search_result|note)\/([0-9a-f]{24})/i.exec(u.pathname)?.[1] || null;
}

/** window.__INITIAL_STATE__ is a JS object literal, not JSON: it contains bare `undefined`. */
export function initialState(html: string): any {
  const m = /window\.__INITIAL_STATE__\s*=\s*([\s\S]*?)<\/script>/.exec(html);
  if (!m) return null;
  const src = m[1].trim().replace(/;\s*$/, '').replace(/([:\[,])\s*undefined\b/g, '$1null');
  try { return JSON.parse(src); } catch { return null; }
}

/** Topic tags are written inline as #topic[话题]#; keep the words, drop the markup. */
const cleanDesc = (s: string) => s.replace(/#([^#\[\n]+)\[[^\]]*\]#/g, '#$1').replace(/\[[^\]\s]{1,8}R\]/g, '').trim();

export function parseXhs(html: string, url: string, id: string | null): ReadResult {
  const st = initialState(html);
  const map = st?.note?.noteDetailMap || {};
  const note = (id && map[id]?.note) || (Object.values(map) as any[]).find((x) => x?.note?.noteId)?.note;
  if (note && (note.title || note.desc)) {
    const tags = (note.tagList || []).map((t: any) => t?.name).filter(Boolean);
    const text = [cleanDesc(note.desc || ''), tags.length ? `标签：${tags.map((t: string) => `#${t}`).join(' ')}` : '',
      note.type === 'video' ? '（视频笔记）' : (note.imageList?.length ? `（${note.imageList.length} 张图片）` : '')].filter(Boolean).join('\n\n');
    return {
      skill: 'xhs', url, site: '小红书', title: note.title || '', author: note.user?.nickname || note.user?.nickName, text,
      ...(Number(note.time) > 1e12 ? { published: new Date(Number(note.time)).toISOString().slice(0, 10) } : {}),
    };
  }
  const title = meta(html, 'og:title').replace(/\s*-\s*小红书\s*$/, '');
  const desc = meta(html, 'description') || meta(html, 'og:description');
  if (title && !/小红书\s*-\s*你的生活|rednote|你访问的页面不见了/i.test(title + titleTag(html)) && desc) return { skill: 'xhs', url, site: '小红书', title, text: desc };
  throw new SkillError('needs_login', 'Xiaohongshu did not show this note without a login', LOGIN_HINT);
}

export const xhs: Skill = {
  id: 'xhs',
  name: { en: 'Xiaohongshu', zh: '小红书' },
  desc: {
    en: 'Notes from share links (xhslink.com, xiaohongshu.com). Most notes need your login cookie.',
    zh: '读取分享链接（xhslink.com、xiaohongshu.com）中的笔记。多数笔记需要你的登录 cookie。',
  },
  login: 'required',
  cookieHelp: {
    en: 'Log in to xiaohongshu.com in your browser → F12 → Network → reload → click the first www.xiaohongshu.com request → copy the whole “Cookie” request header (it must contain web_session).',
    zh: '在浏览器登录 xiaohongshu.com → F12 → 网络(Network) → 刷新 → 点第一个 www.xiaohongshu.com 请求 → 复制完整的 “Cookie” 请求头（需包含 web_session）。',
  },
  match: (u) => /(^|\.)(xiaohongshu\.com|xhslink\.com|rednote\.com)$/.test(u.hostname),
  async read(url, ctx) {
    const r = await fetchText(url, {
      headers: { Referer: 'https://www.xiaohongshu.com/', ...(ctx.cookie ? { Cookie: ctx.cookie } : {}) },
    });
    const final = new URL(r.url);
    const err = final.searchParams.get('error_code');
    if (/\/(404|login|website-login)/.test(final.pathname) || err) {
      const gone = err === '300031' ? 'This note is unavailable (deleted, private, or the share link expired)' : 'Xiaohongshu did not show this note without a login';
      throw new SkillError('needs_login', ctx.cookie ? `${gone}; the saved cookie did not help` : gone, LOGIN_HINT);
    }
    if (r.status >= 400) throw new SkillError('blocked', `Xiaohongshu answered HTTP ${r.status}`);
    return parseXhs(r.body, url, xhsNoteId(final) || xhsNoteId(new URL(url)));
  },
};
