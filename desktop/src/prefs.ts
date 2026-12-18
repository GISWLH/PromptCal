// Local (per-device) preferences and the appearance switchboard. Kept separate from settings.ts so that
// low-level modules (the art backdrop, effects) can read them without import cycles.

export type Motion = 'full' | 'calm' | 'off';
export type Backdrop = 'paper' | 'glass' | 'bare';
export const PALETTES = ['riso', 'bauhaus', 'matisse', 'pastel', 'ink'] as const;
export type Palette = (typeof PALETTES)[number];

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export const prefs = {
  get theme() { return localStorage.getItem('pc.theme') || 'auto'; },
  /** Opacity of the paper sheet behind the widget (new key in 0.4 so the sturdier default applies). */
  get opacity() { return Number(localStorage.getItem('pc.paper') || '0.93'); },
  get layer() { return localStorage.getItem('pc.layer') || 'bottom'; },
  get taskbar() { return localStorage.getItem('pc.taskbar') === '1'; },
  get palette(): Palette { const v = localStorage.getItem('pc.palette') as Palette; return PALETTES.includes(v) ? v : 'riso'; },
  get backdrop(): Backdrop { const v = localStorage.getItem('pc.backdrop'); return v === 'glass' || v === 'bare' ? v : 'paper'; },
  get motion(): Motion { const v = localStorage.getItem('pc.motion'); return v === 'full' || v === 'calm' || v === 'off' ? v : reduced() ? 'calm' : 'full'; },
  get particles() { return localStorage.getItem('pc.particles') !== '0'; },
  get contours() { return localStorage.getItem('pc.contours') !== '0'; },
  get weekStart() { return localStorage.getItem('pc.weekStart') === '0' ? 0 : 1; },
  get weekNumbers() { return localStorage.getItem('pc.weekNumbers') === '1'; },
  get artSeed() { return Number(localStorage.getItem('pc.artSeed') || '7'); },
};

export const isDark = () => document.documentElement.dataset.theme === 'dark';

export function applyAppearance() {
  const root = document.documentElement;
  const dark = prefs.theme === 'dark' || (prefs.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  root.dataset.theme = dark ? 'dark' : 'light';
  root.dataset.palette = prefs.palette;
  root.dataset.backdrop = prefs.backdrop;
  root.dataset.motion = prefs.motion;
  root.dataset.contours = prefs.contours ? 'on' : 'off';
  root.style.setProperty('--alpha', String(prefs.opacity));
  window.dispatchEvent(new Event('pc:appearance'));
}

/** Set a preference and re-apply the look. */
export function setPref(key: string, value: string) {
  localStorage.setItem(key, value);
  applyAppearance();
}
