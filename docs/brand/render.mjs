// usage: node render.mjs page.html out.png W H [dpr=2] [waitMs=400] [selector-to-export-svg] [svg-out]
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const [page, out, W, H, dpr = '2', wait = '400', sel, svgOut] = process.argv.slice(2);
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'C:/Program Files/Google/Chrome/Application/chrome.exe'), headless: true, args: ['--force-color-profile=srgb', '--font-render-hinting=none'] });
const p = await browser.newPage();
await p.setViewport({ width: +W, height: +H, deviceScaleFactor: +dpr });
p.on('console', (m) => console.log('[page]', m.text()));
p.on('pageerror', (e) => console.log('[err]', e.message));
const url = page.startsWith('http') ? page : pathToFileURL(path.resolve(page)).href;
await p.goto(url, { waitUntil: 'networkidle0' });
await p.evaluate(() => document.fonts.ready);
await new Promise((r) => setTimeout(r, +wait));
await p.screenshot({ path: out, clip: { x: 0, y: 0, width: +W, height: +H }, omitBackground: process.env.OMIT === '1' });
if (sel && svgOut) {
  const svg = await p.$eval(sel, (el) => el.outerHTML);
  fs.writeFileSync(svgOut, svg);
}
await browser.close();
console.log('wrote', out);
