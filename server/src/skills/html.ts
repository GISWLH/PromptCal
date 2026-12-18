// Just enough HTML handling to pull readable text out of a page, with no dependencies.

const NAMED: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ensp: ' ', emsp: ' ', thinsp: ' ', zwj: '', zwnj: '',
  hellip: '…', mdash: '—', ndash: '–', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»',
  middot: '·', bull: '•', copy: '©', reg: '®', trade: '™', deg: '°', times: '×', divide: '÷', yen: '¥', euro: '€', pound: '£',
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}

const BLOCK = 'p|div|section|article|header|footer|aside|main|nav|ul|ol|table|tr|blockquote|pre|figure|figcaption|h[1-6]|dl|dt|dd|hr';

/** HTML fragment → plain text with paragraph breaks, list bullets and heading markers. */
export function htmlToText(html: string): string {
  let s = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|noscript|template|svg|iframe|button|select|textarea)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '\n- ')
    .replace(/<h([1-6])\b[^>]*>/gi, '\n\n## ')
    .replace(/<(td|th)\b[^>]*>/gi, ' | ')
    .replace(new RegExp(`</?(?:${BLOCK})\\b[^>]*>`, 'gi'), '\n')
    .replace(/<[^>]+>/g, '');
  s = decodeEntities(s).replace(/\u00a0/g, ' ').replace(/[\u200b-\u200d\ufeff]/g, '');
  return s.split('\n').map((l) => l.replace(/[ \t\f\v]+/g, ' ').trim()).join('\n')
    .replace(/^## *$/gm, '').replace(/^- *$/gm, '').replace(/\n{3,}/g, '\n\n').trim();
}

/** Content of a <meta> tag by name or property (attribute order does not matter). */
export function meta(html: string, key: string): string {
  const re = new RegExp(`<meta\\b(?=[^>]*\\b(?:name|property|itemprop)\\s*=\\s*["']${key.replace(/[.:]/g, '\\$&')}["'])[^>]*>`, 'i');
  const tag = re.exec(html)?.[0];
  if (!tag) return '';
  const c = /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
  return c ? decodeEntities(c[1] ?? c[2] ?? '').trim() : '';
}

export function titleTag(html: string): string {
  const m = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  return m ? decodeEntities(m[1]).replace(/\s+/g, ' ').trim() : '';
}

/**
 * Locates the element whose opening tag starts at `start`, matching nested tags of the same name.
 * Returns where its content begins and ends and where the element ends (after the closing tag);
 * an unclosed element runs to the end of the document.
 */
function span(html: string, start: number): { from: number; to: number; end: number } | null {
  const open = /^<([a-z][a-z0-9]*)\b[^>]*>/i.exec(html.slice(start, start + 4000));
  if (!open) return null;
  const tag = open[1].toLowerCase();
  const from = start + open[0].length;
  if (/^(img|br|hr|meta|link|input|source)$/.test(tag) || open[0].endsWith('/>')) return { from, to: from, end: from };
  const re = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'gi');
  re.lastIndex = from;
  let depth = 1;
  for (let m: RegExpExecArray | null; (m = re.exec(html));) {
    if (m[0].endsWith('/>')) continue;
    depth += m[1] ? -1 : 1;
    if (depth === 0) return { from, to: m.index, end: m.index + m[0].length };
  }
  return { from, to: html.length, end: html.length };
}

/** Inner HTML of the element whose opening tag starts at `start` ('' if there is no tag there). */
export function innerAt(html: string, start: number): string {
  const s = span(html, start);
  return s ? html.slice(s.from, s.to) : '';
}

/** Inner HTML of the first element whose opening tag matches `openRe` (e.g. /<div[^>]+id="js_content"/). */
export function innerOf(html: string, openRe: RegExp): string {
  const m = openRe.exec(html);
  return m ? innerAt(html, m.index) : '';
}

/** Removes whole elements (with their content) by tag name: page chrome that is never the article. */
export function dropElements(html: string, tags: string[]): string {
  let out = html;
  for (const tag of tags) {
    const re = new RegExp(`<${tag}\\b[^>]*>`, 'gi');
    for (let m = re.exec(out), guard = 0; m && guard < 500; m = re.exec(out), guard++) {
      const s = span(out, m.index);
      out = out.slice(0, m.index) + out.slice(s ? s.end : m.index + m[0].length);
      re.lastIndex = m.index;
    }
  }
  return out;
}

/** Best guess at a generic page's main text: <article>, <main>, a content-looking container, else the body. */
export function mainText(html: string): string {
  const body = innerOf(html, /<body\b[^>]*>/i) || html;
  // Most specific first: the longest <article>, else the longest content-looking container, else <main>.
  for (const re of [/<article\b[^>]*>/gi,
    /<(?:div|section)\b[^>]*\b(?:id|class)\s*=\s*["'][^"']*\b(?:post-?content|entry-content|post-body|rich_media_content|markdown-body|content-body|article-body|article-content|story-body)\b[^"']*["'][^>]*>/gi,
    /<main\b[^>]*>/gi]) {
    const texts: string[] = [];
    for (let m = re.exec(body); m; m = re.exec(body)) texts.push(htmlToText(dropElements(innerAt(body, m.index), ['nav', 'aside', 'footer', 'form'])));
    const best = texts.filter((t) => t.length > 200).sort((a, b) => b.length - a.length)[0];
    if (best) return best;
  }
  return htmlToText(dropElements(body, ['nav', 'aside', 'footer', 'header', 'form']));
}
