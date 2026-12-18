// The backdrop: an irregular paper sheet laid over offset cut-paper sheets (multiply "叠底"), a living
// contour-line field (WebGL), drifting ink motes, ink ripples on click, and pointer parallax.
// Everything is decorative (pointer-events: none) and throttles itself: ~30 fps while you interact,
// a slow ambient tick when idle, a full stop after a long idle or when hidden, and it honours Motion.
import { prefs, isDark } from './prefs';

type RGB = [number, number, number];
const M = 16; // paper inset from the window edge (room for the under-sheets to peek out)

// ---------- small math helpers ----------
function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const hexToRgb = (s: string): RGB => {
  const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(s.trim());
  return m ? [parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255] : [0.1, 0.1, 0.1];
};
const css = (rgb: RGB, a: number) => `rgba(${Math.round(rgb[0] * 255)},${Math.round(rgb[1] * 255)},${Math.round(rgb[2] * 255)},${a})`;

/** A point (and outward normal) at arc length s along a rounded rectangle. */
function onRoundRect(x: number, y: number, w: number, h: number, r: number, s: number): [number, number, number, number] {
  const ew = w - 2 * r, eh = h - 2 * r, q = (Math.PI * r) / 2;
  const segs = [ew, q, eh, q, ew, q, eh, q];
  let i = 0;
  while (i < 7 && s > segs[i]) { s -= segs[i]; i++; }
  const arc = (cx: number, cy: number, a0: number): [number, number, number, number] => {
    const a = a0 + s / r;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r, Math.cos(a), Math.sin(a)];
  };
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

/** Closed Catmull-Rom spline through points, as an SVG path. */
function smoothPath(pts: [number, number][]): string {
  const n = pts.length;
  const p = (i: number) => pts[(i + n) % n];
  let d = `M${p(0)[0].toFixed(1)} ${p(0)[1].toFixed(1)}`;
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d + 'Z';
}

/** A rounded rectangle whose edge wanders like torn / hand-cut paper (periodic noise along the perimeter). */
function wobblyRect(x: number, y: number, w: number, h: number, r: number, amp: number, seed: number, step = 46): string {
  const rnd = mulberry(seed);
  const P = 2 * (w - 2 * r) + 2 * (h - 2 * r) + 2 * Math.PI * r;
  const waves = [1, 2, 3, 5, 8, 13].map((k) => ({ k: k + Math.floor(P / 900) * k, ph: rnd() * Math.PI * 2, a: (rnd() * 0.6 + 0.4) / Math.sqrt(k) }));
  const sum = waves.reduce((s, v) => s + v.a, 0);
  const n = Math.max(24, Math.round(P / step));
  const pts: [number, number][] = [];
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

// ---------- WebGL contour field ----------
const VERT = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
const FRAG = `
#ifdef GL_OES_standard_derivatives
#extension GL_OES_standard_derivatives : enable
#endif
precision highp float;
uniform vec2 uRes; uniform float uScale, uTime, uInkA, uAccA, uZoom;
uniform vec3 uInk, uAcc, uPtr;
uniform vec4 uRip[4];
float hash(vec2 p){p=fract(p*vec2(127.1,311.7));p+=dot(p,p+34.56);return fract(p.x*p.y*95.43);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x),u.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=noise(p)*a;p=mat2(.8,.6,-.6,.8)*p*2.03;a*=.5;}return s/.9375;}
float height(vec2 p){vec2 w=vec2(fbm(p+uTime*.045),fbm(p-uTime*.035+3.7));return fbm(p+w*1.7);}
float fw(float v){
#ifdef GL_OES_standard_derivatives
  return fwidth(v);
#else
  return .02;
#endif
}
float contour(float v,float width){float d=abs(fract(v)-.5)/max(fw(v),1e-4);return 1.-smoothstep(0.,width,d);}
void main(){
  vec2 size=uRes/uScale;
  vec2 c=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y)/uScale;
  vec2 q=c;
  for(int i=0;i<4;i++){vec4 r=uRip[i]; if(r.w<=0.) continue;
    vec2 d=c-r.xy; float dist=length(d); float x=(dist-r.z*240.)/22.; float g=exp(-.5*x*x);
    q+=(dist>.01?d/dist:vec2(0.))*x*g*16.*r.w*exp(-r.z*1.7);}
  float m=min(size.x,size.y);
  float h=height(q/m*uZoom);
  vec2 pd=(c-uPtr.xy)/m; h+=uPtr.z*.2*exp(-dot(pd,pd)*16.);
  float s=h*13.;
  float line=contour(s,1.);
  float idx=contour(s/5.,1.5);
  vec2 uv=c/size; float e=length((uv-.5)*vec2(1.,1.15));
  float vig=mix(.28,1.,smoothstep(.18,.68,e));
  float ai=line*uInkA*vig, aa=idx*uAccA*vig;
  float a=clamp(ai+aa*(1.-ai),0.,1.);
  gl_FragColor=vec4(uInk*ai+uAcc*aa*(1.-ai),a);
}`;

class Contours {
  gl: WebGLRenderingContext;
  prog: WebGLProgram;
  u: Record<string, WebGLUniformLocation | null> = {};
  scale = 0.6;
  ok = true;
  constructor(public canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'low-power' });
    if (!gl) throw new Error('no webgl');
    this.gl = gl;
    gl.getExtension('OES_standard_derivatives');
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link');
    this.prog = p;
    gl.useProgram(p);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(p, 'a');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    for (const n of ['uRes', 'uScale', 'uTime', 'uInkA', 'uAccA', 'uZoom', 'uInk', 'uAcc', 'uPtr', 'uRip']) this.u[n] = gl.getUniformLocation(p, n);
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.ok = false; });
  }
  draw(w: number, h: number, time: number, ink: RGB, acc: RGB, inkA: number, accA: number, ptr: [number, number, number], rips: number[]) {
    if (!this.ok) return;
    const gl = this.gl;
    const bw = Math.max(2, Math.round(w * this.scale)), bh = Math.max(2, Math.round(h * this.scale));
    if (this.canvas.width !== bw || this.canvas.height !== bh) { this.canvas.width = bw; this.canvas.height = bh; gl.viewport(0, 0, bw, bh); }
    gl.uniform2f(this.u.uRes, bw, bh);
    gl.uniform1f(this.u.uScale, this.scale);
    gl.uniform1f(this.u.uTime, time);
    gl.uniform1f(this.u.uInkA, inkA);
    gl.uniform1f(this.u.uAccA, accA);
    gl.uniform1f(this.u.uZoom, 2.4);
    gl.uniform3f(this.u.uInk, ...ink);
    gl.uniform3f(this.u.uAcc, ...acc);
    gl.uniform3f(this.u.uPtr, ...ptr);
    gl.uniform4fv(this.u.uRip, new Float32Array(rips));
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

// ---------- the stage ----------
interface Mote { x: number; y: number; vx: number; vy: number; r: number; kind: number; c: number; a: number; ph: number }
interface Ripple { x: number; y: number; t0: number; c: number }

const NS = 'http://www.w3.org/2000/svg';
const svg = (tag: string, attrs: Record<string, string> = {}) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};

export const art = (() => {
  const stage = document.createElement('div');
  stage.className = 'stage';
  stage.setAttribute('aria-hidden', 'true');

  const back = svg('svg', { class: 'sheets' });
  const sun = svg('circle', { class: 'under u3' });
  const sheet = svg('path', { class: 'sheet' });
  // The offset sheets only show where they peek out from under the paper (a mask cuts the paper out),
  // so a translucent paper never turns muddy.
  const defs = svg('defs');
  const mask = svg('mask', { id: 'pc-peek', maskUnits: 'userSpaceOnUse' });
  const maskBg = svg('rect', { x: '0', y: '0', fill: 'white' });
  const maskHole = svg('path', { fill: 'black' });
  mask.append(maskBg, maskHole);
  defs.appendChild(mask);
  const unders = svg('g', { class: 'unders', mask: 'url(#pc-peek)' });
  unders.append(sun);
  back.append(defs, unders, sheet);

  const clip = document.createElement('div');
  clip.className = 'art-clip';
  const blobs = document.createElement('div');
  blobs.className = 'blobs';
  for (let i = 1; i <= 4; i++) {
    const wrap = document.createElement('div');
    wrap.className = `blob-wrap w${i}`;
    const b = document.createElement('i');
    b.className = `blob b${i}`;
    wrap.appendChild(b);
    blobs.appendChild(wrap);
  }
  const glCanvas = document.createElement('canvas');
  glCanvas.className = 'contours';
  const fx = document.createElement('canvas');
  fx.className = 'fx';
  const grain = document.createElement('div');
  grain.className = 'grain';
  clip.append(blobs, glCanvas, grain, fx);

  const front = svg('svg', { class: 'edges' });
  const edge1 = svg('path', { class: 'edge e1', pathLength: '1' });
  const edge2 = svg('path', { class: 'edge e2', pathLength: '1' });
  front.append(edge1, edge2);
  stage.append(back, clip, front);

  let contours: Contours | null = null;
  try { contours = new Contours(glCanvas); } catch { glCanvas.remove(); }
  const ctx = fx.getContext('2d')!;

  let W = 0, H = 0, dpr = 1;
  let palette: RGB[] = [];
  let ink: RGB = [0.1, 0.1, 0.1];
  const motes: Mote[] = [];
  const ripples: Ripple[] = [];
  const ptr = { x: -9999, y: -9999, sx: 0, sy: 0, in: 0, inT: 0, px: 0, py: 0 };
  let clock = 0, last = performance.now(), lastActive = performance.now(), lastGl = 0, raf = 0;

  function readColors() {
    const cs = getComputedStyle(document.documentElement);
    palette = ['--c1', '--c2', '--c3', '--c4'].map((v) => hexToRgb(cs.getPropertyValue(v) || '#4f7cff'));
    ink = hexToRgb(cs.getPropertyValue('--ink') || '#1d1a17');
  }

  function layout() {
    W = window.innerWidth;
    H = window.innerHeight;
    dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const seed = prefs.artSeed;
    const x = M, y = M, w = W - 2 * M, h = H - 2 * M;
    for (const el of [back, front]) { el.setAttribute('viewBox', `0 0 ${W} ${H}`); el.setAttribute('width', String(W)); el.setAttribute('height', String(H)); }
    const paper = wobblyRect(x, y, w, h, 30, 5, seed);
    sheet.setAttribute('d', paper);
    maskHole.setAttribute('d', paper);
    maskBg.setAttribute('width', String(W));
    maskBg.setAttribute('height', String(H));
    edge1.setAttribute('d', paper);
    edge2.setAttribute('d', wobblyRect(x + 2, y - 1, w - 1, h + 1, 32, 4, seed + 11, 60));
    const rnd = mulberry(seed + 9);
    sun.setAttribute('cx', String(x + w - 70 - rnd() * Math.min(120, w * 0.15)));
    sun.setAttribute('cy', String(y + 8));
    sun.setAttribute('r', '19');
    clip.style.clipPath = `path('${paper}')`;
    fx.width = Math.round(W * dpr);
    fx.height = Math.round(H * dpr);
    // motes: density scales with area
    const want = prefs.particles && prefs.motion === 'full' ? Math.round(Math.min(60, (W * H) / 20000)) : 0;
    const r = mulberry(seed + 21);
    motes.length = 0;
    for (let i = 0; i < want; i++) {
      motes.push({ x: r() * W, y: r() * H, vx: 0, vy: 0, r: 0.8 + r() * 2.2, kind: Math.floor(r() * 4), c: Math.floor(r() * 4), a: 0.3 + r() * 0.45, ph: r() * 6.28 });
    }
    paint(true);
  }

  // ---------- drawing ----------
  function drawFx(now: number, dt: number) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const t = clock;
    for (const m of motes) {
      const ang = Math.sin(m.x * 0.0035 + t * 0.12 + m.ph) + Math.cos(m.y * 0.004 - t * 0.09);
      m.vx = lerp(m.vx, Math.cos(ang) * 8, 0.02);
      m.vy = lerp(m.vy, Math.sin(ang) * 8 - 3, 0.02);
      const dx = m.x - ptr.sx, dy = m.y - ptr.sy, d2 = dx * dx + dy * dy;
      if (ptr.in > 0.05 && d2 < 140 * 140) {
        const d = Math.sqrt(d2) || 1, f = (1 - d / 140) * 90 * ptr.in;
        m.vx += (dx / d) * f * 0.05;
        m.vy += (dy / d) * f * 0.05;
      }
      m.x += m.vx * dt * 2;
      m.y += m.vy * dt * 2;
      if (m.x < -10) m.x = W + 10; else if (m.x > W + 10) m.x = -10;
      if (m.y < -10) m.y = H + 10; else if (m.y > H + 10) m.y = -10;
      const col = palette[m.c] || ink;
      const tw = 0.75 + 0.25 * Math.sin(t * 1.3 + m.ph);
      ctx.globalAlpha = m.a * tw;
      ctx.strokeStyle = ctx.fillStyle = css(m.kind === 3 ? ink : col, 1);
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (m.kind === 0) { ctx.arc(m.x, m.y, m.r, 0, 6.283); ctx.fill(); }
      else if (m.kind === 1) { ctx.arc(m.x, m.y, m.r + 1.6, 0, 6.283); ctx.stroke(); }
      else if (m.kind === 2) { const s = m.r + 1.5; ctx.moveTo(m.x - s, m.y); ctx.lineTo(m.x + s, m.y); ctx.moveTo(m.x, m.y - s); ctx.lineTo(m.x, m.y + s); ctx.stroke(); }
      else { const s = m.r + 2, a = t * 0.3 + m.ph; ctx.moveTo(m.x - Math.cos(a) * s, m.y - Math.sin(a) * s); ctx.lineTo(m.x + Math.cos(a) * s, m.y + Math.sin(a) * s); ctx.stroke(); }
    }
    // ink ripples: three expanding rings + a burst of short squiggles
    for (let i = ripples.length - 1; i >= 0; i--) {
      const rp = ripples[i];
      const age = (now - rp.t0) / 1000;
      if (age > 1.1) { ripples.splice(i, 1); continue; }
      const col = palette[rp.c] || ink;
      for (let k = 0; k < 3; k++) {
        const a = age - k * 0.11;
        if (a <= 0) continue;
        const rad = 6 + (1 - Math.pow(1 - Math.min(1, a / 0.9), 3)) * (70 + k * 18);
        ctx.globalAlpha = Math.max(0, 0.55 * (1 - a / 0.95)) * (k === 0 ? 1 : 0.6);
        ctx.strokeStyle = css(k === 1 ? ink : col, 1);
        ctx.lineWidth = Math.max(0.4, 1.8 - a * 1.6);
        ctx.beginPath();
        ctx.ellipse(rp.x, rp.y, rad, rad * 0.92, 0.3, 0, 6.283);
        ctx.stroke();
      }
      if (age < 0.5) {
        const p = age / 0.5, ease = 1 - Math.pow(1 - p, 3);
        ctx.globalAlpha = 0.8 * (1 - p);
        ctx.strokeStyle = css(col, 1);
        ctx.lineWidth = 1.6;
        for (let s = 0; s < 6; s++) {
          const ang = (s / 6) * 6.283 + rp.c;
          const r0 = 10 + ease * 18, r1 = r0 + 10 * (1 - p) + 4;
          const ax = rp.x + Math.cos(ang) * r0, ay = rp.y + Math.sin(ang) * r0;
          const bx = rp.x + Math.cos(ang) * r1, by = rp.y + Math.sin(ang) * r1;
          const nx = -Math.sin(ang) * 3, ny = Math.cos(ang) * 3;
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.quadraticCurveTo((ax + bx) / 2 + nx, (ay + by) / 2 + ny, bx, by);
          ctx.stroke();
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawGl(now: number) {
    if (!contours || !prefs.contours || prefs.backdrop === 'bare') return;
    const dark = isDark();
    const rips: number[] = [];
    for (let i = 0; i < 4; i++) {
      const rp = ripples[ripples.length - 1 - i];
      if (rp) rips.push(rp.x, rp.y, (now - rp.t0) / 1000, 1); else rips.push(0, 0, 0, 0);
    }
    const accent = palette[0] || ink;
    contours.draw(W, H, clock * (prefs.motion === 'calm' ? 0.5 : 1), dark ? [0.92, 0.9, 0.86] : ink, accent,
      dark ? 0.1 : 0.075, dark ? 0.22 : 0.17, [ptr.sx, ptr.sy, ptr.in], rips);
  }

  /** Render one frame. `force` paints even when the loop is stopped (layout, theme changes). */
  function paint(force = false) {
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (prefs.motion !== 'off') clock += dt;
    // pointer smoothing + parallax
    ptr.in = lerp(ptr.in, ptr.inT, 0.06);
    ptr.sx = lerp(ptr.sx, ptr.x, 0.12);
    ptr.sy = lerp(ptr.sy, ptr.y, 0.12);
    const tx = ptr.inT ? (ptr.x / W - 0.5) * 2 : 0, ty = ptr.inT ? (ptr.y / H - 0.5) * 2 : 0;
    ptr.px = lerp(ptr.px, tx, 0.05);
    ptr.py = lerp(ptr.py, ty, 0.05);
    if (prefs.motion === 'full') {
      stage.style.setProperty('--px', ptr.px.toFixed(3));
      stage.style.setProperty('--py', ptr.py.toFixed(3));
    }
    drawFx(now, dt);
    const glEvery = idle(now) ? 125 : prefs.motion === 'calm' ? 66 : 33;
    if (force || now - lastGl >= glEvery) { lastGl = now; drawGl(now); }
  }

  const idle = (now: number) => now - lastActive > 25000 && ripples.length === 0;

  function loop() {
    raf = 0;
    if (document.hidden || prefs.motion === 'off') return;
    const now = performance.now();
    const quiet = idle(now);
    if (quiet !== (document.documentElement.dataset.idle === '1')) {
      if (quiet) document.documentElement.dataset.idle = '1'; else delete document.documentElement.dataset.idle;
    }
    if (now - lastActive > 3 * 60000) return; // long idle: freeze until the pointer comes back
    paint();
    if (quiet) { setTimeout(() => { if (!raf) raf = requestAnimationFrame(loop); }, 120); return; } // ambient tick
    raf = requestAnimationFrame(loop);
  }
  const wake = () => {
    lastActive = performance.now();
    if (document.documentElement.dataset.idle) delete document.documentElement.dataset.idle;
    if (!raf && !document.hidden && prefs.motion !== 'off') raf = requestAnimationFrame(loop);
  };

  // ---------- events ----------
  window.addEventListener('pointermove', (e) => { ptr.x = e.clientX; ptr.y = e.clientY; ptr.inT = 1; wake(); }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { ptr.inT = 0; wake(); });
  window.addEventListener('blur', () => { ptr.inT = 0; });
  window.addEventListener('keydown', wake, { passive: true });
  window.addEventListener('wheel', wake, { passive: true });
  window.addEventListener('pointerdown', (e) => {
    if (prefs.motion === 'off' || (e.target as HTMLElement).closest?.('.modal-back, .palette-back, input, textarea, select')) return;
    ripple(e.clientX, e.clientY);
  }, { passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
  let resizeRaf = 0;
  window.addEventListener('resize', () => { cancelAnimationFrame(resizeRaf); resizeRaf = requestAnimationFrame(layout); });
  window.addEventListener('pc:appearance', () => {
    readColors();
    layout();
    stage.style.setProperty('--px', '0');
    stage.style.setProperty('--py', '0');
    wake();
  });

  function ripple(x: number, y: number, color?: number) {
    ripples.push({ x, y, t0: performance.now(), c: color ?? Math.floor(Math.random() * 4) });
    if (ripples.length > 6) ripples.shift();
    wake();
  }

  return {
    el: stage,
    mount(parent: HTMLElement) {
      parent.prepend(stage);
      readColors();
      layout();
      stage.classList.add('drawn');
      wake();
    },
    ripple,
    /** Pick a new composition (seeded layout of the sheets). */
    reshuffle() {
      localStorage.setItem('pc.artSeed', String(Math.floor(Math.random() * 1e6)));
      layout();
      stage.classList.remove('drawn');
      void stage.offsetWidth;
      stage.classList.add('drawn');
      wake();
    },
  };
})();
