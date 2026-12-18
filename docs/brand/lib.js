// Shared drawing helpers for the PromptCal brand ("Line & Layer").
// Ported from desktop/src/art.ts so brand art and the app share the same hand.
const INK = {
  blue: '#2b50ff', pink: '#ff4f9a', yellow: '#ffc21a', teal: '#00a88f',
  ink: '#1d1a17', paper: '#f8f3e9', white: '#ffffff', orange: '#f08c00',
};

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function onRoundRect(x, y, w, h, r, s) {
  const ew = w - 2 * r, eh = h - 2 * r, q = (Math.PI * r) / 2;
  const segs = [ew, q, eh, q, ew, q, eh, q];
  let i = 0;
  while (i < 7 && s > segs[i]) { s -= segs[i]; i++; }
  const arc = (cx, cy, a0) => { const a = a0 + s / r; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r, Math.cos(a), Math.sin(a)]; };
  switch (i) {
    case 0: return [x + r + s, y, 0, -1];
    case 1: return arc(x + w - r, y + r, -Math.PI / 2);
    case 2: return [x + w, y + r + s, 1, 0];
    case 3: return arc(x + w - r, y + h - r, 0);
    case 4: return [x + w - r - s, y + h, 0, 1];
    case 5: return arc(x + r, y + h - r, Math.PI / 2);
    case 6: return [x, y + h - r - s, -1, 0];
    default: return arc(x + r, y + r, Math.PI);
  }
}

const f = (n) => (Math.round(n * 10) / 10).toString();

function smoothPath(pts, closed = true) {
  const n = pts.length;
  const p = (i) => closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))];
  let d = `M${f(p(0)[0])} ${f(p(0)[1])}`;
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const [p0, p1, p2, p3] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(p2[0])} ${f(p2[1])}`;
  }
  return closed ? d + 'Z' : d;
}

/** Rounded rectangle whose edge wanders like hand-cut / torn paper. */
function wobblyRect(x, y, w, h, r, amp, seed, step = 46) {
  const rnd = mulberry(seed);
  const P = 2 * (w - 2 * r) + 2 * (h - 2 * r) + 2 * Math.PI * r;
  const waves = [1, 2, 3, 5, 8, 13].map((k) => ({ k: k + Math.floor(P / 900) * k, ph: rnd() * Math.PI * 2, a: (rnd() * 0.6 + 0.4) / Math.sqrt(k) }));
  const sum = waves.reduce((s, v) => s + v.a, 0);
  const n = Math.max(24, Math.round(P / step));
  const pts = [];
  for (let i = 0; i < n; i++) {
    const s = (i / n) * P;
    const [px, py, nx, ny] = onRoundRect(x, y, w, h, r, s);
    let o = 0;
    for (const v of waves) o += v.a * Math.sin((s / P) * Math.PI * 2 * v.k + v.ph);
    o = (o / sum) * amp;
    pts.push([px + nx * o, py + ny * o]);
  }
  return smoothPath(pts);
}

/** A hand-cut circle / blob. irregular: 0 = circle. */
function blob(cx, cy, rx, ry, amp, seed, n = 28, rot = 0) {
  const rnd = mulberry(seed);
  const waves = [2, 3, 4, 5].map((k) => ({ k, ph: rnd() * 6.283, a: (rnd() * 0.7 + 0.3) / k }));
  const sum = waves.reduce((s, v) => s + v.a, 0);
  const pts = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    let o = 0;
    for (const v of waves) o += v.a * Math.sin(t * v.k + v.ph);
    const k = 1 + (o / sum) * amp;
    const x = Math.cos(t) * rx * k, y = Math.sin(t) * ry * k;
    pts.push([cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot)]);
  }
  return smoothPath(pts);
}

/** Tapered brush-pen stroke along a centreline (array of points), as a filled outline. */
function brushStroke(pts, width, { taperIn = 0.18, taperOut = 0.3, minW = 0.18, wobble = 0.12, seed = 1 } = {}) {
  const rnd = mulberry(seed);
  const n = pts.length;
  const L = [], R = [];
  const ph = rnd() * 6.28;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let dx = b[0] - a[0], dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    dx /= len; dy /= len;
    let k = 1;
    if (t < taperIn) k = minW + (1 - minW) * Math.sin((t / taperIn) * Math.PI / 2);
    if (t > 1 - taperOut) k = Math.min(k, minW + (1 - minW) * Math.sin(((1 - t) / taperOut) * Math.PI / 2));
    k *= 1 + wobble * Math.sin(t * 17 + ph);
    const w = (width * k) / 2;
    L.push([pts[i][0] - dy * w, pts[i][1] + dx * w]);
    R.push([pts[i][0] + dy * w, pts[i][1] - dx * w]);
  }
  const all = L.concat(R.reverse());
  // round caps are implied by the taper; draw as one closed smooth outline
  return smoothPath(all, true);
}

/** The pen circle you draw around "today": ~1.12 turns, overshooting, slightly drifting. */
function penLoop(cx, cy, rx, ry, { turns = 1.12, start = -2.2, drift = 0.08, rot = -0.2, seed = 3, n = 90 } = {}) {
  const rnd = mulberry(seed);
  const ph = rnd() * 6.28;
  const pts = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const a = start + t * turns * Math.PI * 2;
    const k = 1 + drift * (t - 0.5) + 0.035 * Math.sin(a * 2 + ph);
    const x = Math.cos(a) * rx * k, y = Math.sin(a) * ry * k;
    pts.push([cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot)]);
  }
  return pts;
}

/** A wavy underline squiggle centreline. */
function squiggle(x0, y0, x1, waves = 4, amp = 6, n = 80) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    pts.push([x0 + (x1 - x0) * t, y0 + Math.sin(t * Math.PI * 2 * waves) * amp * (0.7 + 0.3 * Math.sin(t * 3))]);
  }
  return pts;
}

/** SVG filter defs: riso ink (fine speckle + patchy density + rough edge). */
function risoDefs(id = 'riso', { freq = 1.1, cut = 0.58, coarse = 0.16, rough = 2.2, seed = 4 } = {}) {
  const s = 9, a = 1 + s * cut;
  return `
  <filter id="${id}" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB">
    <feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="2" seed="${seed}" result="n"/>
    <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  ${-s} 0 0 0 ${a.toFixed(3)}" result="speck"/>
    <feTurbulence type="fractalNoise" baseFrequency="0.011" numOctaves="3" seed="${seed + 3}" result="c"/>
    <feColorMatrix in="c" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  ${-coarse * 4} 0 0 0 ${(1 + coarse * 1.2).toFixed(3)}" result="patch"/>
    <feComposite in="speck" in2="patch" operator="arithmetic" k1="1" result="mask"/>
    <feComposite in="SourceGraphic" in2="mask" operator="in" result="inked"/>
    <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="${seed + 7}" result="warp"/>
    <feDisplacementMap in="inked" in2="warp" scale="${rough}" xChannelSelector="R" yChannelSelector="G"/>
  </filter>`;
}

if (typeof module !== 'undefined') module.exports = { INK, mulberry, smoothPath, wobblyRect, blob, brushStroke, penLoop, squiggle, risoDefs };
