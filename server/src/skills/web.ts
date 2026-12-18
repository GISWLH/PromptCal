// Any other web page: title, description and the main text, read straight from the HTML.
import { fetchText, SkillError, UA_HONEST } from './http.ts';
import { mainText, meta, titleTag } from './html.ts';
import type { ReadResult, Skill } from './types.ts';

/** Links that read better in another form, e.g. an arXiv PDF → its abstract page. */
export function rewrite(url: string): string {
  const u = new URL(url);
  const arxiv = /^\/pdf\/([^/?#]+?)(?:\.pdf)?$/.exec(u.pathname);
  if (/(^|\.)arxiv\.org$/.test(u.hostname) && arxiv) return `https://arxiv.org/abs/${arxiv[1]}`;
  return url;
}

export function parseWeb(html: string, url: string): ReadResult {
  const site = meta(html, 'og:site_name') || new URL(url).hostname.replace(/^www\./, '');
  const title = meta(html, 'og:title') || meta(html, 'twitter:title') || meta(html, 'citation_title') || titleTag(html);
  const desc = meta(html, 'og:description') || meta(html, 'description') || meta(html, 'citation_abstract');
  let text = mainText(html);
  if (desc && !text.includes(desc.slice(0, 40))) text = `${desc}\n\n${text}`;
  const author = meta(html, 'author') || meta(html, 'article:author') || meta(html, 'citation_author') || undefined;
  const published = (meta(html, 'article:published_time') || meta(html, 'citation_publication_date') || meta(html, 'date')).slice(0, 10) || undefined;
  if (!title && text.length < 20) throw new SkillError('empty', 'This page has no readable text (it may need JavaScript or a login)');
  return { skill: 'web', url, site, title, author, published, text };
}

export const web: Skill = {
  id: 'web',
  name: { en: 'Web pages', zh: '网页' },
  desc: { en: 'Any other public page: blogs, news, docs, GitHub, arXiv.', zh: '其他公开网页：博客、新闻、文档、GitHub、arXiv 等。' },
  login: 'none',
  match: () => true,
  async read(url) {
    let r = await fetchText(rewrite(url));
    // Some sites (Wikipedia among them) turn away anonymous browser look-alikes but welcome an honest client.
    if (r.status === 403 || r.status === 429) r = await fetchText(rewrite(url), { headers: { 'User-Agent': UA_HONEST } });
    const type = r.headers.get('content-type') || '';
    if (r.status === 404 || r.status === 410) throw new SkillError('not_found', `Page not found (HTTP ${r.status})`);
    if (r.status === 401 || r.status === 403) throw new SkillError('blocked', `The site refused to show this page (HTTP ${r.status})`);
    if (r.status >= 400) throw new SkillError('blocked', `The site answered HTTP ${r.status}`);
    if (/application\/pdf/.test(type)) throw new SkillError('unsupported', 'PDF files cannot be read yet', 'Link the page that hosts the PDF, or paste the abstract');
    if (type && !/html|xml|text\/plain/.test(type)) throw new SkillError('unsupported', `Not a web page (${type.split(';')[0]})`);
    if (/text\/plain/.test(type)) return { skill: 'web', url, site: new URL(url).hostname, title: '', text: r.body.trim() };
    return parseWeb(r.body, r.url === rewrite(url) ? url : r.url);
  },
};
