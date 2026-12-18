// WeChat Official Account articles (mp.weixin.qq.com). Public pages; a WeChat in-app user agent avoids most
// "environment abnormal" captchas.
import { fetchText, SkillError, UA_WECHAT } from './http.ts';
import { decodeEntities, htmlToText, innerOf, meta } from './html.ts';
import type { ReadResult, Skill } from './types.ts';

const jsVar = (html: string, name: string): string => {
  const m = new RegExp(`var\\s+${name}\\s*=\\s*(?:htmlDecode\\()?\\s*(["'])((?:\\\\.|(?!\\1).)*)\\1`).exec(html);
  if (!m) return '';
  return decodeEntities(m[2].replace(/\\x([0-9a-f]{2})/gi, (_, x) => String.fromCharCode(parseInt(x, 16))).replace(/\\(.)/g, '$1')).trim();
};

/** WeChat's captcha interstitial carries the real article in target_url. */
function unwrap(url: string): string {
  try {
    const u = new URL(url);
    if (u.pathname.includes('appmsgcaptcha')) return u.searchParams.get('target_url') || url;
  } catch { /* not a URL */ }
  return url;
}

export function parseWechat(html: string, url: string): ReadResult {
  if (/环境异常|完成验证后即可继续访问|wappoc_appmsgcaptcha/.test(html) && !/id="js_content"/.test(html)) {
    throw new SkillError('blocked', 'WeChat asked for a captcha', 'Open the article in WeChat and paste its text instead');
  }
  if (/该内容已被发布者删除|此内容因违规无法查看|内容已被删除|该公众号已迁移/.test(html) && !/id="js_content"/.test(html)) {
    throw new SkillError('not_found', 'This WeChat article was deleted or is unavailable');
  }
  const title = jsVar(html, 'msg_title') || meta(html, 'og:title') || meta(html, 'twitter:title');
  const author = jsVar(html, 'nickname') || meta(html, 'og:article:author') || jsVar(html, 'user_name');
  const ct = Number(jsVar(html, 'ct') || /var\s+ct\s*=\s*"?(\d{9,})/.exec(html)?.[1] || 0);
  const desc = jsVar(html, 'msg_desc') || meta(html, 'og:description') || meta(html, 'description');
  let text = htmlToText(innerOf(html, /<div\b[^>]*\bid\s*=\s*["']js_content["'][^>]*>/i));
  // Picture posts ("图片消息") keep their words in a JS variable instead of #js_content.
  if (text.length < 40) text = [jsVar(html, 'content_noencode'), text, desc].filter(Boolean).join('\n\n');
  if (!title && !text) throw new SkillError('empty', 'Could not find the article text on this WeChat page');
  return {
    skill: 'wechat', url, title, author, site: '微信公众号', text,
    ...(ct ? { published: new Date(ct * 1000).toISOString().slice(0, 10) } : {}),
  };
}

export const wechat: Skill = {
  id: 'wechat',
  name: { en: 'WeChat articles', zh: '微信公众号' },
  desc: { en: 'Articles on mp.weixin.qq.com. No login needed.', zh: '读取 mp.weixin.qq.com 文章，无需登录。' },
  login: 'none',
  match: (u) => u.hostname === 'mp.weixin.qq.com',
  async read(url) {
    const r = await fetchText(unwrap(url), { headers: { 'User-Agent': UA_WECHAT } });
    if (r.status === 404) throw new SkillError('not_found', 'WeChat article not found');
    if (r.status >= 400) throw new SkillError('blocked', `WeChat answered HTTP ${r.status}`);
    return parseWechat(r.body, unwrap(url));
  },
};
