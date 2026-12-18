// X / Twitter posts. FxTwitter's public API gives full text, quotes and X Articles without a login;
// X's own embed endpoint (cdn.syndication.twimg.com) is the fallback.
import { fetchJson, SkillError } from './http.ts';
import type { ReadResult, Skill } from './types.ts';

export function tweetRef(u: URL): { user: string; id: string } | null {
  const m = /^\/(?:([A-Za-z0-9_]{1,15})|i(?:\/web)?)\/status(?:es)?\/(\d+)/.exec(u.pathname);
  return m ? { user: m[1] || 'i', id: m[2] } : null;
}

/** Token the embed endpoint expects (same derivation as Vercel's react-tweet). */
export const syndicationToken = (id: string) => ((Number(id) / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, '');

/** X Article bodies come as Draft.js blocks. */
function articleText(a: any): string {
  return (a?.content?.blocks || []).map((b: any) => {
    const t = String(b.text || '');
    if (!t.trim()) return '';
    if (/^header/.test(b.type)) return `\n## ${t}`;
    if (/list-item$/.test(b.type)) return `- ${t}`;
    if (b.type === 'blockquote') return `> ${t}`;
    return t;
  }).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

const day = (s: unknown) => { const d = new Date(String(s || '')); return Number.isNaN(d.getTime()) ? undefined : d.toISOString().slice(0, 10); };

export function fromFx(t: any, url: string): ReadResult {
  const author = t.author?.name ? `${t.author.name} (@${t.author.screen_name})` : undefined;
  const media = [...(t.media?.photos || []).map(() => '[photo]'), ...(t.media?.videos || []).map(() => '[video]')].join(' ');
  if (t.article) {
    return { skill: 'x', url, site: 'X', title: t.article.title || '', author, published: day(t.created_at), text: articleText(t.article) || t.article.preview_text || '' };
  }
  const quote = t.quote ? `\n\n> 引用 ${t.quote.author?.name || ''} (@${t.quote.author?.screen_name || ''}): ${t.quote.text || ''}` : '';
  const text = `${t.text || ''}${media ? `\n\n${media}` : ''}${quote}`.trim();
  return { skill: 'x', url, site: 'X', title: '', author, published: day(t.created_at), text };
}

export const x: Skill = {
  id: 'x',
  name: { en: 'X (Twitter)', zh: 'X（推特）' },
  desc: {
    en: 'Posts, threads’ first post, quotes and X Articles, via the public FxTwitter API. No login needed.',
    zh: '推文、引用与 X 长文（Articles），经公开的 FxTwitter API 读取，无需登录。',
  },
  login: 'none',
  match: (u) => /(^|\.)(x\.com|twitter\.com|fxtwitter\.com|fixupx\.com|vxtwitter\.com|fixvx\.com)$/.test(u.hostname),
  async read(url) {
    const ref = tweetRef(new URL(url));
    if (!ref) throw new SkillError('unsupported', 'Only links to a single post (…/status/<id>) can be read on X');
    const fx = await fetchJson<any>(`https://api.fxtwitter.com/${ref.user}/status/${ref.id}`).catch(() => null);
    if (fx?.data?.tweet) return fromFx(fx.data.tweet, url);
    const s = await fetchJson<any>(`https://cdn.syndication.twimg.com/tweet-result?id=${ref.id}&token=${syndicationToken(ref.id)}&lang=en`).catch(() => null);
    const d = s?.data;
    if (d?.text) {
      const text = d.note_tweet?.note_tweet_results?.result?.text || d.text;
      return { skill: 'x', url, site: 'X', title: '', author: d.user ? `${d.user.name} (@${d.user.screen_name})` : undefined, published: day(d.created_at), text };
    }
    if (fx?.status === 404 || s?.status === 404) throw new SkillError('not_found', 'This post was deleted, is private, or does not exist');
    throw new SkillError('blocked', 'X did not return this post');
  },
};
