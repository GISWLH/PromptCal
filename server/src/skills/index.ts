// Reading skills: turn a link the user shares into readable text for the AI. Each skill knows one family of
// sites; the generic web reader takes everything else. Settings (on/off, login cookies) live in the DB.
import { getSetting, setSetting } from '../db.ts';
import { SkillError } from './http.ts';
import type { ReadResult, Skill } from './types.ts';
import { wechat } from './wechat.ts';
import { zhihu } from './zhihu.ts';
import { xhs } from './xhs.ts';
import { x } from './x.ts';
import { web } from './web.ts';

export { SkillError } from './http.ts';
export type { ReadResult } from './types.ts';

export const SKILLS: Skill[] = [wechat, zhihu, xhs, x, web];

interface Stored { autoSummarize?: boolean; disabled?: string[]; cookies?: Record<string, string> }
const stored = () => getSetting<Stored>('skills', {});

export const autoSummarize = () => stored().autoSummarize !== false;

/** Public view of the skills for the settings screen; cookies are never sent back, only a hint. */
export function skillsStatus() {
  const s = stored();
  return {
    autoSummarize: s.autoSummarize !== false,
    skills: SKILLS.map((k) => ({
      id: k.id, name: k.name, desc: k.desc, login: k.login, cookieHelp: k.cookieHelp || null,
      enabled: !(s.disabled || []).includes(k.id),
      hasCookie: !!s.cookies?.[k.id],
      cookieHint: s.cookies?.[k.id] ? `${s.cookies[k.id].length} chars` : '',
    })),
  };
}

export function updateSkills(body: { autoSummarize?: boolean; skills?: Record<string, { enabled?: boolean; cookie?: string | null }> }) {
  const s = stored();
  const next: Stored = { ...s, disabled: [...(s.disabled || [])], cookies: { ...(s.cookies || {}) } };
  if (typeof body.autoSummarize === 'boolean') next.autoSummarize = body.autoSummarize;
  for (const [id, p] of Object.entries(body.skills || {})) {
    if (!SKILLS.some((k) => k.id === id)) continue;
    if (typeof p.enabled === 'boolean') next.disabled = p.enabled ? next.disabled!.filter((d) => d !== id) : [...new Set([...next.disabled!, id])];
    if (p.cookie === null || p.cookie === '') delete next.cookies![id];
    else if (typeof p.cookie === 'string') next.cookies![id] = p.cookie.replace(/^cookie:\s*/i, '').replace(/[\r\n]+/g, '').trim().slice(0, 8000);
  }
  setSetting('skills', next);
  return skillsStatus();
}

/** Finds http(s) links in free text (markdown links included), without trailing punctuation. */
export function findUrls(text: string): string[] {
  const out: string[] = [];
  for (const m of String(text).matchAll(/https?:\/\/[^\s<>"'()\[\]{}，。！？、；：“”‘’（）【】《》]+/g)) {
    const u = m[0].replace(/[.,;:!?…]+$/, '');
    if (!out.includes(u)) out.push(u);
  }
  return out;
}

/** Links that wrap another link: Zhihu's outbound redirect, Google's and WeChat's link wrappers. */
function unwrap(u: URL): URL {
  const target = u.searchParams.get('target') || u.searchParams.get('url') || u.searchParams.get('q');
  if (target && /^(link\.zhihu\.com|www\.google\.[a-z.]+|weixin110\.qq\.com|link\.csdn\.net)$/.test(u.hostname) && /^https?:\/\//.test(target)) {
    try { return new URL(target); } catch { /* keep the wrapper */ }
  }
  return u;
}

export const skillFor = (url: string): Skill => {
  const u = unwrap(new URL(url));
  return SKILLS.find((k) => k.id !== 'web' && k.match(u)) || web;
};

/** Reads a link with the matching skill. Text is clipped to `maxChars`; failures throw SkillError. */
export async function readUrl(input: string, maxChars = 16000): Promise<ReadResult> {
  const raw = String(input || '').trim();
  const first = findUrls(raw)[0] || (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(raw) ? `https://${raw}` : '');
  if (!first) throw new SkillError('unsupported', 'That is not a web link');
  let u: URL;
  try { u = unwrap(new URL(first)); } catch { throw new SkillError('unsupported', 'That is not a valid web link'); }
  const url = u.toString();
  const s = stored();
  const skill = skillFor(url);
  if ((s.disabled || []).includes(skill.id)) {
    throw new SkillError('disabled', `The ${skill.name.en} skill is turned off`, 'Turn it on in Settings → Skills');
  }
  const r = await skill.read(url, { cookie: s.cookies?.[skill.id] });
  const text = r.text.length > maxChars ? r.text.slice(0, maxChars) : r.text;
  if (!r.title && !text.trim()) throw new SkillError('empty', 'The page had no readable text');
  return {
    ...r, title: r.title.replace(/\s+/g, ' ').trim().slice(0, 300), text,
    ...(r.text.length > maxChars ? { truncated: true } : {}),
  };
}
