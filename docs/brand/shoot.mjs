// Screenshots of the real PromptCal UI (vite dev + throwaway server), with a transparent background so
// the widget can be composed onto any "desktop".
// usage: node shoot.mjs out.png W H [key=value ...]   keys: theme palette view lang chat inbox sidebar dpr wait hover
import puppeteer from 'puppeteer-core';

const [out, W, H, ...kv] = process.argv.slice(2);
const o = Object.fromEntries(kv.map((s) => s.split('=')));
const dpr = +(o.dpr || 2);
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'C:/Program Files/Google/Chrome/Application/chrome.exe'),
  headless: true,
  args: ['--force-color-profile=srgb', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist', '--font-render-hinting=none'],
});
const page = await browser.newPage();
await page.setViewport({ width: +W, height: +H, deviceScaleFactor: dpr });
await page.emulateTimezone('America/New_York');
page.on('pageerror', (e) => console.log('[err]', e.message));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('[page]', m.text()); });

const chat = o.chat === '0' ? [] : [
  { role: 'user', content: 'lunch w/ Mia fri 1pm' },
  { role: 'assistant', content: 'Done. **Lunch with Mia** is on Friday, Dec 18, 13:00–14:00 at Soba Ya. You have a free hour after it, before Write release notes.', actions: [{ summary: 'Created “Lunch with Mia” · Fri 18 Dec 13:00', ok: true }] },
];
await page.evaluateOnNewDocument((s) => {
  // Freeze "now" at Friday 18 Dec 2026, 11:42 New York time.
  const Real = Date, offset = Real.parse('2026-12-18T11:42:00-05:00') - Real.now();
  class FakeDate extends Real { constructor(...a) { if (a.length === 0) super(Real.now() + offset); else super(...a); } static now() { return Real.now() + offset; } }
  window.Date = FakeDate;
  if (sessionStorage.getItem('seeded')) return;
  sessionStorage.setItem('seeded', '1');
  localStorage.clear();
  localStorage.setItem('dev.serverUrl', 'http://127.0.0.1:8791');
  localStorage.setItem('dev.token', 'demo-token-for-screenshots-0001');
  localStorage.setItem('pc.lang', s.lang || 'en');
  localStorage.setItem('pc.tz', 'America/New_York');
  localStorage.setItem('pc.chat', JSON.stringify(s.chat));
  localStorage.setItem('pc.chatOpen', s.chatOpen ?? '1');
  localStorage.setItem('pc.sidebar', s.sidebar ?? '1');
  localStorage.setItem('pc.inboxOpen', s.inbox ?? '0');
  localStorage.setItem('pc.artSeed', s.seed || '7');
  localStorage.setItem('pc.motion', s.motion || 'full');
  if (s.backdrop) localStorage.setItem('pc.backdrop', s.backdrop);
}, { ...o, chat });

const q = new URLSearchParams({ theme: o.theme || 'light', palette: o.palette || 'riso', view: o.view || 'timeGridWeek' });
await page.goto(`http://localhost:1420/?${q}`, { waitUntil: 'networkidle0' });
await page.evaluate(() => document.fonts.ready);
if (o.hover !== '0') {
  const [hx, hy] = (o.hover || `${Math.round(W * 0.62)},${Math.round(H * 0.42)}`).split(',').map(Number);
  await page.mouse.move(hx - 40, hy - 20);
  await page.mouse.move(hx, hy, { steps: 12 });
}
if (o.eval) await page.evaluate(o.eval);
if (o.press) { await new Promise((r) => setTimeout(r, 2500)); for (const k of o.press.split('+')) await page.keyboard.press(k); }
if (o.type) { await new Promise((r) => setTimeout(r, 400)); await page.keyboard.type(o.type, { delay: 40 }); }
await new Promise((r) => setTimeout(r, +(o.wait || 4200)));
await page.screenshot({ path: out, omitBackground: true });
await browser.close();
console.log('wrote', out);
