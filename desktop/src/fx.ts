// Small motion helpers: confetti bursts, page-turn view transitions, staggered text.
import { prefs } from './prefs';

const motionOn = () => prefs.motion !== 'off';

/** A burst of riso-coloured paper bits (dots, squares, squiggles) from a point. */
export function burst(x: number, y: number, n = 16) {
  if (!motionOn()) return;
  const host = document.createElement('div');
  host.className = 'burst';
  host.style.left = `${x}px`;
  host.style.top = `${y}px`;
  document.body.appendChild(host);
  const count = prefs.motion === 'calm' ? Math.round(n / 2) : n;
  for (let i = 0; i < count; i++) {
    const bit = document.createElement('i');
    const kind = i % 4;
    bit.className = `bit k${kind} c${(i % 4) + 1}`;
    host.appendChild(bit);
    const ang = (i / count) * Math.PI * 2 + Math.random() * 0.5;
    const dist = 26 + Math.random() * 34;
    const dx = Math.cos(ang) * dist, dy = Math.sin(ang) * dist;
    const rot = (Math.random() - 0.5) * 540;
    bit.animate([
      { transform: 'translate(-50%,-50%) scale(.4) rotate(0deg)', opacity: 1 },
      { transform: `translate(calc(-50% + ${dx * 0.75}px), calc(-50% + ${dy * 0.75 - 8}px)) scale(1) rotate(${rot * 0.6}deg)`, opacity: 1, offset: 0.55 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy + 18}px)) scale(.7) rotate(${rot}deg)`, opacity: 0 },
    ], { duration: 700 + Math.random() * 300, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' });
  }
  setTimeout(() => host.remove(), 1100);
}

export function burstFrom(el: Element, n?: number) {
  const r = el.getBoundingClientRect();
  burst(r.left + r.width / 2, r.top + r.height / 2, n);
}

type VT = { finished: Promise<void> };
/**
 * Runs a DOM change as a page-turn: the calendar sheet flips away like a tear-off calendar.
 * `settled` resolves when the new state has rendered (FullCalendar renders asynchronously).
 */
export function pageTurn(dir: 'next' | 'prev' | 'swap', change: () => void, settled?: () => Promise<void>) {
  const doc = document as Document & { startViewTransition?: (cb: () => Promise<void> | void) => VT };
  if (!motionOn() || !doc.startViewTransition || document.querySelector('.modal-back')) { change(); return; }
  document.documentElement.dataset.vt = dir;
  const vt = doc.startViewTransition(async () => {
    const done = settled?.();
    change();
    await Promise.race([done ?? Promise.resolve(), new Promise<void>((r) => setTimeout(r, 160))]);
  });
  vt.finished.finally(() => { delete document.documentElement.dataset.vt; });
}

/** Splits text into spans that rise in one after another. */
export function stagger(text: string, cls = 'ch', baseDelay = 0, step = 28): HTMLElement[] {
  const seg = (Intl as any).Segmenter ? [...new (Intl as any).Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].map((s: any) => s.segment as string) : [...text];
  return seg.map((c, i) => {
    const s = document.createElement('span');
    s.className = cls;
    s.textContent = c === ' ' ? '\u00a0' : c;
    s.style.animationDelay = `${baseDelay + i * step}ms`;
    return s;
  });
}
