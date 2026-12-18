// Outbound HTTP for the reading skills: browser-like headers, timeouts, a size cap, charset decoding,
// and a guard that keeps fetches (and every redirect hop) off loopback and private networks.
import dns from 'node:dns/promises';
import net from 'node:net';

export const UA_DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
export const UA_HONEST = 'PromptCal-Reader/0.5 (self-hosted calendar; reads links its user shares; +https://github.com/GISWLH/PromptCal)';
export const UA_WECHAT = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.47(0x18002f2c) NetType/WIFI Language/zh_CN';

export type SkillErrorCode = 'needs_login' | 'blocked' | 'not_found' | 'unsupported' | 'network' | 'disabled' | 'empty';

/** A reading failure the agent (and the UI) can explain: code + a human hint. */
export class SkillError extends Error {
  code: SkillErrorCode;
  hint?: string;
  constructor(code: SkillErrorCode, message: string, hint?: string) {
    super(message);
    this.code = code;
    this.hint = hint;
  }
}

/**
 * True for loopback, private, link-local, CGNAT, multicast and other non-public addresses.
 * 198.18.0.0/15 is allowed on purpose: proxies in "fake-IP" mode (Clash, sing-box) resolve every host into it.
 */
export function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
  }
  const x = ip.toLowerCase();
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(x);
  if (mapped) return isPrivateIp(mapped[1]);
  return x === '::' || x === '::1' || x.startsWith('fc') || x.startsWith('fd') || x.startsWith('fe8') || x.startsWith('fe9')
    || x.startsWith('fea') || x.startsWith('feb') || x.startsWith('ff');
}

async function assertPublic(u: URL) {
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new SkillError('unsupported', `Only http(s) links can be read: ${u.protocol}`);
  if (process.env.PROMPTCAL_TEST_ALLOW_LOCAL_FETCH === '1') return; // tests serve pages from 127.0.0.1
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (/^localhost$|\.localhost$|\.local$|\.internal$/i.test(host)) throw new SkillError('unsupported', 'Local addresses cannot be read');
  const addrs = net.isIP(host) ? [host] : (await dns.lookup(host, { all: true }).catch(() => { throw new SkillError('network', `Cannot resolve ${host}`); })).map((a) => a.address);
  if (!addrs.length || addrs.some(isPrivateIp)) throw new SkillError('unsupported', 'Local or private network addresses cannot be read');
}

export interface FetchOpts {
  headers?: Record<string, string>;
  timeoutMs?: number;
  maxBytes?: number;
  /** Follow redirects (default true); every hop is checked against private networks. */
  follow?: boolean;
}
export interface FetchResult { status: number; url: string; headers: Headers; body: string; bytes: number }

/** GET with a hard timeout and size cap. Returns the final URL after redirects. Never throws on HTTP status. */
export async function fetchText(url: string, o: FetchOpts = {}): Promise<FetchResult> {
  const maxBytes = o.maxBytes ?? 8_000_000;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), o.timeoutMs ?? 20000);
  try {
    let cur = new URL(url);
    for (let hop = 0; hop < 8; hop++) {
      await assertPublic(cur);
      const res = await fetch(cur, {
        redirect: 'manual',
        signal: ctrl.signal,
        headers: {
          'User-Agent': UA_DESKTOP,
          Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
          'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
          ...o.headers,
        },
      });
      const loc = res.headers.get('location');
      if (res.status >= 300 && res.status < 400 && loc && o.follow !== false) {
        void res.body?.cancel();
        cur = new URL(loc, cur);
        continue;
      }
      const buf = await readCapped(res, maxBytes);
      return { status: res.status, url: cur.toString(), headers: res.headers, body: decode(buf, res.headers.get('content-type') || ''), bytes: buf.length };
    }
    throw new SkillError('network', 'Too many redirects');
  } catch (e: any) {
    if (e instanceof SkillError) throw e;
    if (e?.name === 'AbortError') throw new SkillError('network', 'The page took too long to load');
    throw new SkillError('network', `Could not load the page: ${e?.cause?.code || e?.message || e}`);
  } finally {
    clearTimeout(timer);
  }
}

async function readCapped(res: Response, max: number): Promise<Buffer> {
  if (!res.body) return Buffer.alloc(0);
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of res.body as any as AsyncIterable<Uint8Array>) {
    size += c.length;
    if (size > max) { chunks.push(Buffer.from(c).subarray(0, c.length - (size - max))); break; }
    chunks.push(Buffer.from(c));
  }
  return Buffer.concat(chunks);
}

function decode(buf: Buffer, contentType: string): string {
  let cs = /charset=["']?([\w-]+)/i.exec(contentType)?.[1];
  if (!cs) cs = /<meta[^>]+charset=["']?([\w-]+)/i.exec(buf.subarray(0, 4096).toString('latin1'))?.[1];
  cs = (cs || 'utf-8').toLowerCase();
  if (cs === 'gb2312') cs = 'gbk';
  try { return new TextDecoder(cs).decode(buf); } catch { return buf.toString('utf8'); }
}

export async function fetchJson<T = any>(url: string, o: FetchOpts = {}): Promise<{ status: number; data: T | null }> {
  const r = await fetchText(url, { ...o, headers: { Accept: 'application/json', ...o.headers } });
  try { return { status: r.status, data: JSON.parse(r.body) as T }; } catch { return { status: r.status, data: null }; }
}
