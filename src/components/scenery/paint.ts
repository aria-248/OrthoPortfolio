/**
 * Seven quiet landscapes, drawn by code at the size of the screen so the detail stays fine.
 * Everything is measured in units where the view is 300 high. The upper 42% is kept as open sky,
 * because the greeting sits there.
 */
import type { SceneId } from '@/domain/settings';

export type Part = 'dawn' | 'day' | 'dusk' | 'night';

export interface Sky { top: string; upper: string; low: string; haze: string; sun: string; tint: string; k: number; ink: string }
/** `ink` is the greeting's colour: it is checked against top and upper in tests/unit/looks.test.ts */
export const SKIES: Record<Part, Sky> = {
  dawn: { top: '#b7c6e2', upper: '#e3cfdc', low: '#ffe3c6', haze: '#f2d3c8', sun: '#fff0cf', tint: '#6b5078', k: 0.4, ink: '#2b2142' },
  day: { top: '#9ccde8', upper: '#c2e1ee', low: '#ecf5f0', haze: '#d3e6ea', sun: '#fffbe6', tint: '#2f7390', k: 0.04, ink: '#0a2d3b' },
  dusk: { top: '#38336a', upper: '#6b4a7f', low: '#f3ad82', haze: '#b9798a', sun: '#ffd9a0', tint: '#3a2458', k: 0.5, ink: '#fff6ee' },
  night: { top: '#0c1631', upper: '#17284f', low: '#3a5683', haze: '#2a4069', sun: '#f4eed8', tint: '#0e1f42', k: 0.7, ink: '#eef3ff' },
};

export function partOfDay(d: Date): Part {
  const h = d.getHours() + d.getMinutes() / 60;
  return h < 5 || h >= 19.5 ? 'night' : h < 8 ? 'dawn' : h < 16.75 ? 'day' : 'dusk';
}

/* ---------------- small tools ---------------- */

type C = CanvasRenderingContext2D;
type RGB = [number, number, number];
const rgb = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const css = (c: RGB, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = (n: number) => {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
};
const noise = (x: number) => {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return hash(i) * (1 - u) + hash(i + 1) * u;
};
/** 0–1, rough or smooth depending on the number of octaves */
const fbm = (x: number, oct: number, seed: number) => {
  let v = 0;
  let a = 0.5;
  let n = 0;
  for (let o = 0; o < oct; o++) {
    v += a * noise(x * 2 ** o + seed * 57.3 + o * 13.7);
    n += a;
    a *= 0.5;
  }
  return v / n;
};

interface Env { c: C; W: number; sky: Sky; part: Part; r: () => number; /** local colour, seen in this light, at this distance */ col: (hex: string, far?: number) => RGB }

const line = (W: number, f: (x: number) => number, step = 2): [number, number][] => {
  const out: [number, number][] = [];
  for (let x = -4; x <= W + 4; x += step) out.push([x, f(x)]);
  return out;
};
function fillBelow({ c }: Env, pts: [number, number][], fill: string | CanvasGradient, to = 304) {
  c.beginPath();
  c.moveTo(pts[0][0], to);
  for (const [x, y] of pts) c.lineTo(x, y);
  c.lineTo(pts[pts.length - 1][0], to);
  c.closePath();
  c.fillStyle = fill;
  c.fill();
}
const fade = (c: C, y0: number, y1: number, a: string, b: string) => {
  const g = c.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, a);
  g.addColorStop(1, b);
  return g;
};
/** A hill that dissolves into the haze towards its foot */
function hill(e: Env, f: (x: number) => number, hex: string, far: number, foot: number, melt = 0.55, step = 2) {
  const pts = line(e.W, f, step);
  const top = Math.min(...pts.map((p) => p[1]));
  fillBelow(e, pts, fade(e.c, top, foot, css(e.col(hex, far)), css(mix(e.col(hex, far), rgb(e.sky.haze), melt))));
}

/* ---------------- things that grow ---------------- */

function pine({ c }: Env, x: number, y: number, h: number, fill: string, r: () => number) {
  const w = h * (0.17 + r() * 0.06);
  c.fillStyle = fill;
  c.beginPath();
  c.moveTo(x, y - h);
  const tiers = h > 13 ? 6 : 3;
  for (let i = 1; i <= tiers; i++) {
    const t = i / tiers;
    const ty = y - h + h * 0.95 * t;
    c.lineTo(x + w * t * (0.85 + r() * 0.3), ty);
    c.lineTo(x + w * t * 0.45, ty - h * 0.035);
  }
  c.lineTo(x + h * 0.02, y);
  c.lineTo(x - h * 0.02, y);
  for (let i = tiers; i >= 1; i--) {
    const t = i / tiers;
    const ty = y - h + h * 0.95 * t;
    c.lineTo(x - w * t * 0.45, ty - h * 0.035);
    c.lineTo(x - w * t * (0.85 + r() * 0.3), ty);
  }
  c.closePath();
  c.fill();
}
function pines(e: Env, f: (x: number) => number, n: number, lo: number, hi: number, hex: string, far: number, where: (x: number) => number = () => 1, sink = 1) {
  const list: [number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    const x = e.r() * (e.W + 16) - 8;
    if (e.r() > where(x)) continue;
    list.push([x, f(x) + sink + e.r() * hi * 0.35, lo + (hi - lo) * e.r() ** 1.6]);
  }
  list.sort((a, b) => a[1] - b[1]);
  for (const [x, y, h] of list) pine(e, x, y, h, css(e.col(hex, Math.max(0, far + (e.r() - 0.5) * 0.12))), e.r);
}
/** A leafy crown built from many small dabs, lit from above */
function crown({ c, r }: Env, x: number, y: number, w: number, h: number, dark: RGB, light: RGB, n = 60) {
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2;
    const q = Math.sqrt(r());
    const dx = Math.cos(a) * q;
    const dy = Math.sin(a) * q;
    c.fillStyle = css(mix(dark, light, Math.min(1, Math.max(0, 0.42 - dy * 0.5 - dx * 0.12 + (r() - 0.5) * 0.35))), 0.92);
    c.beginPath();
    c.ellipse(x + dx * w, y + dy * h, w * (0.1 + r() * 0.13), h * (0.09 + r() * 0.12), 0, 0, 7);
    c.fill();
  }
}
function tree(e: Env, x: number, y: number, h: number, far = 0, n = 70, hex = '#4f8a4c') {
  const { c } = e;
  const small = n < 100;
  c.strokeStyle = css(e.col('#4a3a2e', far));
  c.lineWidth = Math.max(0.35, h * 0.05);
  c.beginPath();
  c.moveTo(x, y);
  c.quadraticCurveTo(x + h * 0.03, y - h * 0.3, x, y - h * 0.6);
  c.moveTo(x, y - h * 0.36);
  c.lineTo(x - h * 0.14, y - h * 0.56);
  c.moveTo(x, y - h * 0.4);
  c.lineTo(x + h * 0.15, y - h * 0.6);
  c.stroke();
  const d = e.col(hex, far);
  if (small) {
    c.fillStyle = css(mix(d, e.col('#12302b', far), 0.3));
    c.beginPath();
    c.ellipse(x, y - h * 0.66, h * 0.33, h * 0.27, 0, 0, 7);
    c.fill();
  }
  crown(e, x, y - h * 0.68, h * 0.37, h * 0.31, mix(d, e.col('#12302b', far), 0.45), mix(d, rgb(e.sky.sun), 0.3), n);
}
function palm(e: Env, x: number, y: number, h: number, lean: number, far: number) {
  const { c, r } = e;
  const tx = x + lean * h;
  const ty = y - h;
  c.strokeStyle = css(e.col('#5b4838', far));
  c.lineCap = 'round';
  c.lineWidth = Math.max(0.5, h * 0.028);
  c.beginPath();
  c.moveTo(x, y);
  c.quadraticCurveTo(x + lean * h * 0.15, y - h * 0.6, tx, ty);
  c.stroke();
  const n = 11;
  for (let i = 0; i < n; i++) {
    const a = Math.PI * (1.12 - (i / (n - 1)) * 1.24) + (r() - 0.5) * 0.16;
    const L = h * (0.3 + r() * 0.08);
    const ex = tx + Math.cos(a) * L;
    const ey = ty - Math.sin(a) * L * 0.55 + L * 0.3;
    const mx = tx + Math.cos(a) * L * 0.55;
    const my = ty - Math.sin(a) * L * 0.72 - L * 0.08;
    c.strokeStyle = css(e.col(i % 2 ? '#3f7a4a' : '#5a9455', far));
    c.lineWidth = Math.max(0.3, h * 0.011);
    c.beginPath();
    c.moveTo(tx, ty);
    c.quadraticCurveTo(mx, my, ex, ey);
    c.stroke();
    c.lineWidth = Math.max(0.22, h * 0.007);
    c.beginPath();
    for (let j = 2; j <= 12; j++) {
      const t = j / 12;
      const px = (1 - t) ** 2 * tx + 2 * (1 - t) * t * mx + t * t * ex;
      const py = (1 - t) ** 2 * ty + 2 * (1 - t) * t * my + t * t * ey;
      const l = L * 0.2 * Math.sin(Math.PI * (0.18 + t * 0.75));
      c.moveTo(px, py);
      c.lineTo(px + Math.cos(a) * l * 0.5 - l * 0.12, py + l);
      c.moveTo(px, py);
      c.lineTo(px + Math.cos(a) * l * 0.5 + l * 0.22, py + l * 0.8);
    }
    c.stroke();
  }
}
function grass(e: Env, f: (x: number) => number, n: number, lo: number, hi: number, hexes: string[], far = 0, spread = 10) {
  const { c, r } = e;
  c.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const x = r() * e.W;
    const y = f(x) + r() * spread;
    const h = lo + (hi - lo) * r();
    c.strokeStyle = css(e.col(hexes[(r() * hexes.length) | 0], far), 0.85);
    c.lineWidth = 0.35 + r() * 0.4;
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(x + (r() - 0.4) * h * 0.2, y - h * 0.6, x + (r() - 0.35) * h * 0.55, y - h);
    c.stroke();
  }
}
function cottage(e: Env, x: number, y: number, s: number, far = 0) {
  const { c } = e;
  c.fillStyle = css(e.col('#efe6d6', far));
  c.fillRect(x, y - s * 0.55, s, s * 0.55);
  c.fillStyle = css(e.col('#a8573f', far));
  c.beginPath();
  c.moveTo(x - s * 0.12, y - s * 0.52);
  c.lineTo(x + s * 0.2, y - s * 0.95);
  c.lineTo(x + s * 0.8, y - s * 0.95);
  c.lineTo(x + s * 1.12, y - s * 0.52);
  c.closePath();
  c.fill();
  c.fillStyle = e.part === 'night' || e.part === 'dusk' ? '#ffd27a' : css(e.col('#5c6b73', far));
  c.fillRect(x + s * 0.18, y - s * 0.38, s * 0.16, s * 0.17);
  c.fillRect(x + s * 0.62, y - s * 0.38, s * 0.16, s * 0.17);
}

/* ---------------- sky, water, mist ---------------- */

function sky(e: Env, sunX: number, sunY: number) {
  const { c, W, part } = e;
  const s = e.sky;
  const g = c.createLinearGradient(0, 0, 0, 230);
  g.addColorStop(0, s.top);
  g.addColorStop(0.55, s.upper);
  g.addColorStop(1, s.low);
  c.fillStyle = g;
  c.fillRect(0, 0, W, 300);
  if (part === 'night') {
    for (let i = 0; i < W * 0.45; i++) {
      const y = e.r() ** 1.5 * 150;
      c.fillStyle = `rgba(255,255,255,${(0.25 + e.r() * 0.6) * (1 - y / 190)})`;
      c.beginPath();
      c.arc(e.r() * W, y, 0.25 + e.r() * 0.45, 0, 7);
      c.fill();
    }
  }
  const glow = c.createRadialGradient(sunX, sunY, 2, sunX, sunY, part === 'night' ? 75 : 150);
  // eased, so no edge shows
  for (let i = 0; i <= 10; i++) glow.addColorStop(i / 10, css(rgb(s.sun), (part === 'night' ? 0.26 : 0.55) * (1 - i / 10) ** 2.4));
  c.fillStyle = glow;
  c.fillRect(0, 0, W, 300);
  c.fillStyle = css(rgb(s.sun), 0.96);
  c.beginPath();
  if (part === 'night') {
    c.arc(sunX, sunY, 6.5, Math.PI * 0.35, Math.PI * 1.5);
    c.quadraticCurveTo(sunX - 5.6, sunY + 0.6, sunX + 6.5 * Math.cos(Math.PI * 0.35), sunY + 6.5 * Math.sin(Math.PI * 0.35));
  } else c.arc(sunX, sunY, 7.5, 0, 7);
  c.fill();
  // thin high cloud, more of it towards the horizon
  for (let i = 0; i < W / 26; i++) {
    const y = 34 + e.r() * 116;
    const x = e.r() * W;
    const w = 18 + e.r() * 58;
    const a = (part === 'night' ? 0.05 : part === 'dusk' ? 0.16 : 0.34) * (0.4 + e.r() * 0.6);
    for (let k = 0; k < 9; k++) {
      const q = (e.r() - 0.5) * 2;
      const cw = w * (0.22 + e.r() * 0.3);
      const ch = (1.1 + e.r() * 2.3) * (1.2 - Math.abs(q));
      const cx = x + q * w * 0.7;
      const cy = y + (e.r() - 0.5) * 2.4;
      c.save();
      c.translate(cx, cy);
      c.scale(1, ch / cw);
      const cg = c.createRadialGradient(0, 0, 0, 0, 0, cw);
      cg.addColorStop(0, css(mix(rgb(s.low), rgb(s.sun), 0.6), a * 0.6));
      cg.addColorStop(1, css(rgb(s.low), 0));
      c.fillStyle = cg;
      c.fillRect(-cw, -cw, cw * 2, cw * 2);
      c.restore();
    }
  }
}
/** Mirror everything above `y`, soften it, and lay fine ripples over it */
function water(e: Env, y: number, hex: string, to = 304, mirror = 0.5) {
  const { c, W, r } = e;
  c.save();
  c.beginPath();
  c.rect(0, y, W, to - y);
  c.clip();
  c.fillStyle = fade(c, y, to, css(mix(rgb(e.sky.low), e.col(hex, 0.3), 0.45)), css(e.col(hex, 0.05)));
  c.fillRect(0, y, W, to - y);
  c.globalAlpha = mirror;
  c.translate(0, 2 * y);
  c.scale(1, -1);
  c.drawImage(c.canvas, 0, 0, W, 300);
  c.restore();
  c.save();
  c.beginPath();
  c.rect(0, y, W, to - y);
  c.clip();
  c.fillStyle = fade(c, y, to, css(rgb(e.sky.haze), 0.28), css(e.col(hex, 0), 0.42));
  c.fillRect(0, y, W, to - y);
  c.lineCap = 'round';
  for (let i = 0; i < W * 0.9; i++) {
    const t = r();
    const yy = y + 1 + (to - y) * t ** 1.4;
    const L = 2 + t * 16 * r();
    c.strokeStyle = r() < 0.55 ? css(rgb(e.sky.low), 0.1 + r() * 0.22) : css(e.col(hex, 0), 0.08 + r() * 0.14);
    c.lineWidth = 0.25 + t * 0.55;
    c.beginPath();
    const x = r() * W;
    c.moveTo(x, yy);
    c.lineTo(x + L, yy);
    c.stroke();
  }
  c.restore();
}
function mist({ c, W, sky: s, r }: Env, y: number, h: number, a: number, n = 7) {
  for (let i = 0; i < n; i++) {
    const x = r() * W;
    const w = 60 + r() * 130;
    c.save();
    c.translate(x, y + (r() - 0.5) * h * 0.5);
    c.scale(1, (h * (0.35 + r() * 0.4)) / w);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, w);
    g.addColorStop(0, css(mix(rgb(s.haze), rgb(s.low), 0.5), a));
    g.addColorStop(1, css(rgb(s.haze), 0));
    c.fillStyle = g;
    c.fillRect(-w, -w, w * 2, w * 2);
    c.restore();
  }
}
/** Snow and rock on a jagged range: lit faces to one side, shadow to the other */
function peaks(e: Env, f: (x: number) => number, foot: number, far: number, snow: number) {
  const { c, r } = e;
  const pts = line(e.W, f, 1.5);
  const top = Math.min(...pts.map((p) => p[1]));
  fillBelow(e, pts, fade(c, top, foot, css(e.col('#6f86a3', far)), css(mix(e.col('#6f86a3', far), rgb(e.sky.haze), 0.75))));
  c.save();
  c.beginPath();
  c.moveTo(-4, 304);
  for (const [x, y] of pts) c.lineTo(x, y);
  c.lineTo(e.W + 4, 304);
  c.clip();
  const lit = mix(e.col('#ffffff', far * 0.6), rgb(e.sky.sun), e.part === 'night' ? 0.02 : e.part === 'dusk' ? 0.22 : 0.35);
  const shade = e.col('#8ba2c4', far);
  for (const [x, y] of pts) {
    const slope = f(x + 3) - f(x - 3);
    const d = (snow + (r() - 0.5) * 14) * Math.min(1.25, Math.max(0.1, (foot - y) / (foot - top)));
    c.strokeStyle = slope > 0 ? css(shade, 0.55) : css(lit, 0.85);
    c.lineWidth = 1.7;
    c.beginPath();
    c.moveTo(x, y);
    let px = x;
    let py = y;
    for (let k = 0; k < 4; k++) c.lineTo((px += (slope > 0 ? 1 : -1) * r() * 2.6), (py += d / 4));
    c.stroke();
  }
  // ribs of bare rock
  for (let i = 0; i < e.W * 0.5; i++) {
    const x = r() * e.W;
    const y = f(x) + 3 + r() * snow * 1.1;
    c.strokeStyle = css(e.col('#4c5f7c', far), 0.28);
    c.lineWidth = 0.5;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + (r() - 0.5) * 5, y + 3 + r() * 8);
    c.stroke();
  }
  c.restore();
}

/* ---------------- the seven views ---------------- */

export interface Moving {
  /** Flocks: where they fly, how large */
  birds: { y: number; n: number; size: number; speed: number; dir: 1 | -1 }[];
  water?: [number, number];
  boat?: { x: number; y: number; kind: 'row' | 'sail'; size: number };
  drift?: { y: number; h: number; a: number };
  fireflies?: [number, number];
}

const SCENES: Record<SceneId, (e: Env) => Moving> = {
  lake(e) {
    peaks(e, (x) => 178 - 46 * fbm(x / 64, 5, 3) - 14 * Math.exp(-(((x - e.W * 0.7) / 50) ** 2)), 200, 0.5, 24);
    hill(e, (x) => 188 - 26 * fbm(x / 60, 4, 8), '#4d7a78', 0.5, 212);
    const L = (x: number) => 208 - 44 * Math.max(0, 1 - x / (e.W * 0.52)) ** 1.25 - 7 * fbm(x / 22, 3, 5);
    const R = (x: number) => 209 - 58 * Math.max(0, (x - e.W * 0.56) / (e.W * 0.44)) ** 1.35 - 6 * fbm(x / 20, 3, 9);
    hill(e, R, '#3e6e5c', 0.24, 214, 0.2);
    pines(e, R, e.W * 0.8, 4, 13, '#2f5d4a', 0.2, (x) => (x > e.W * 0.52 ? 1 : 0));
    hill(e, L, '#38695a', 0.16, 214, 0.15);
    pines(e, L, e.W * 0.75, 5, 16, '#275242', 0.1, (x) => (x < e.W * 0.5 ? 1 : 0));
    cottage(e, e.W * 0.63, 207, 7, 0.1);
    mist(e, 206, 12, 0.35, 6);
    water(e, 211, '#3b7186');
    const bank = (x: number) => 293 - 10 * fbm(x / 40, 3, 2) + 16 * Math.sin((x / e.W) * Math.PI);
    fillBelow(e, line(e.W, bank), css(e.col('#2f5a43')));
    grass(e, bank, e.W * 1.6, 4, 13, ['#4a7c50', '#7a9a58', '#2f5e44']);
    return { birds: [{ y: 0.47, n: 7, size: 3.4, speed: 7, dir: 1 }, { y: 0.56, n: 4, size: 2.3, speed: 4, dir: -1 }], water: [214, 285], boat: { x: 0.6, y: 236, kind: 'row', size: 11 }, drift: { y: 200, h: 12, a: 0.3 } };
  },
  mist(e) {
    const ridge = (base: number, amp: number, f: number, s: number) => (x: number) => base - amp * fbm(x / f, 4, s);
    const rows: [number, number, number, number, number, number, number][] = [
      [176, 42, 95, 2, 0.8, 1.5, 3.5], [196, 40, 78, 7, 0.64, 2, 5], [216, 40, 66, 13, 0.46, 3, 8], [240, 42, 60, 19, 0.28, 5, 12], [270, 44, 70, 23, 0.12, 8, 18],
    ];
    for (const [b, a, f, s, far, lo, hi] of rows) {
      const g = ridge(b, a, f, s);
      hill(e, g, '#3a6b62', far, b + 30, 0.85);
      pines(e, g, e.W * 0.62, lo, hi, '#2e5a4e', far);
      mist(e, b + 10, 22, 0.42, 6);
    }
    const near = (x: number) => 304 - 36 * Math.max(0, 1 - x / (e.W * 0.4)) - 26 * Math.max(0, (x - e.W * 0.62) / (e.W * 0.38));
    pines(e, near, e.W * 0.34, 20, 48, '#1d4238', 0, (x) => (x < e.W * 0.34 || x > e.W * 0.68 ? 1 : 0.25), 4);
    return { birds: [{ y: 0.46, n: 9, size: 3, speed: 6, dir: -1 }, { y: 0.6, n: 3, size: 2.2, speed: 4, dir: 1 }], drift: { y: 226, h: 24, a: 0.38 } };
  },
  shore(e) {
    const { c, W, r } = e;
    const y0 = 186;
    hill(e, (x) => y0 + 1 - 15 * Math.max(0, 1 - x / (W * 0.4)) * (0.5 + fbm(x / 26, 4, 4)), '#6b8fa0', 0.62, y0, 0.3);
    hill(e, (x) => y0 + 2 - 30 * Math.max(0, (x - W * 0.66) / (W * 0.34)) ** 0.7 * (0.7 + 0.5 * fbm(x / 24, 4, 6)), '#4f7d74', 0.34, y0 + 6, 0.25);
    pines(e, (x) => y0 + 2 - 30 * Math.max(0, (x - W * 0.66) / (W * 0.34)) ** 0.7 * (0.7 + 0.5 * fbm(x / 24, 4, 6)), W * 0.2, 1.5, 4, '#35665a', 0.3, (x) => (x > W * 0.72 ? 1 : 0));
    const lx = W * 0.79;
    c.fillStyle = css(e.col('#f1e9da', 0));
    c.beginPath();
    c.moveTo(lx - 2.2, 176); c.lineTo(lx - 1.3, 149); c.lineTo(lx + 1.3, 149); c.lineTo(lx + 2.2, 176); c.fill();
    c.fillStyle = css(e.col('#8fa0ab', 0));
    c.beginPath();
    c.moveTo(lx + 0.3, 176); c.lineTo(lx + 0.3, 149); c.lineTo(lx + 1.3, 149); c.lineTo(lx + 2.2, 176); c.fill();
    c.fillStyle = css(e.col('#b9503f', 0.12));
    c.fillRect(lx - 1.7, 159, 3.4, 3.4); c.fillRect(lx - 1.6, 145.5, 3.2, 1.2);
    c.fillStyle = e.part === 'day' ? css(e.col('#6d7f86')) : '#ffe19a';
    c.fillRect(lx - 1, 146.6, 2, 2.6);
    water(e, y0, '#3d86a0', 304, 0.3);
    // long swells, closer together towards the horizon
    for (let i = 0; i < 26; i++) {
      const t = (i / 26) ** 1.7;
      const y = y0 + 3 + t * 74;
      c.strokeStyle = css(mix(rgb(e.sky.low), [255, 255, 255], 0.4), 0.16 + t * 0.26);
      c.lineWidth = 0.3 + t * 0.9;
      c.beginPath();
      for (let x = r() * 30 - 30; x < W; ) {
        const L = 14 + r() * 60;
        c.moveTo(x, y);
        c.quadraticCurveTo(x + L / 2, y - 1.4 * t - 0.3, x + L, y + (r() - 0.5) * t * 2);
        x += L + 8 + r() * 50;
      }
      c.stroke();
    }
    const beach = (x: number) => 272 - 14 * (x / W) + 5 * Math.sin(x / 70 + 1);
    c.lineWidth = 2.6;
    c.strokeStyle = 'rgba(255,255,255,.5)';
    c.beginPath();
    line(W, beach, 4).forEach(([x, y], i) => (i ? c.lineTo(x, y - 1 + noise(x / 7) * 2) : c.moveTo(x, y)));
    c.stroke();
    fillBelow(e, line(W, beach), fade(c, 262, 300, css(e.col('#d9c49b', 0.1)), css(e.col('#ecdcb6'))));
    for (let i = 0; i < W * 2; i++) {
      const x = r() * W;
      c.fillStyle = css(e.col(r() < 0.5 ? '#b89d70' : '#fff4d8'), 0.35);
      c.fillRect(x, beach(x) + 4 + r() * 34, 0.6, 0.5);
    }
    const dune = (x: number) => 306 - 34 * Math.max(0, 1 - x / (W * 0.36)) ** 1.4 - 12 * Math.max(0, (x - W * 0.8) / (W * 0.2));
    fillBelow(e, line(W, dune), css(e.col('#cdb688')));
    grass(e, dune, W * 0.9, 6, 19, ['#7f9a63', '#a9b37a', '#5f8259'], 0, 14);
    return { birds: [{ y: 0.5, n: 5, size: 3.6, speed: 9, dir: 1 }, { y: 0.44, n: 3, size: 2.6, speed: 6, dir: -1 }], water: [190, 258], boat: { x: 0.42, y: 205, kind: 'sail', size: 15 } };
  },
  backwater(e) {
    const { c, W, r } = e;
    hill(e, (x) => 184 - 20 * fbm(x / 80, 4, 11), '#6f9a94', 0.7, 200);
    const far = (x: number) => 200 - 4 * fbm(x / 18, 3, 3);
    hill(e, (x) => far(x) - 7 * fbm(x / 9, 3, 21), '#4a7d5c', 0.42, 204, 0.2);
    for (let i = 0; i < W / 9; i++) palm(e, r() * W, 201, 13 + r() * 13, (r() - 0.5) * 0.3, 0.36);
    cottage(e, W * 0.3, 201, 7, 0.25);
    water(e, 201, '#3f7f7c', 304, 0.52);
    // houseboat, thatched and low
    const hx = W * 0.6;
    const hy = 229;
    c.fillStyle = css(e.col('#4b3628'));
    c.beginPath();
    c.moveTo(hx - 21, hy - 3); c.quadraticCurveTo(hx, hy + 5, hx + 21, hy - 4); c.lineTo(hx + 17, hy + 1); c.quadraticCurveTo(hx, hy + 5.5, hx - 17, hy + 1.5); c.fill();
    c.fillStyle = css(e.col('#c69a5d'));
    c.beginPath();
    c.moveTo(hx - 14, hy); c.lineTo(hx - 14, hy - 6); c.quadraticCurveTo(hx - 11, hy - 11.5, hx, hy - 11.5); c.quadraticCurveTo(hx + 10, hy - 11.5, hx + 13, hy - 5.5); c.lineTo(hx + 13, hy); c.fill();
    c.strokeStyle = css(e.col('#8b6435'), 0.7);
    c.lineWidth = 0.35;
    for (let i = -13; i < 13; i += 1.5) { c.beginPath(); c.moveTo(hx + i, hy - 1); c.lineTo(hx + i * 0.86, hy - 10.6 + Math.abs(i) * 0.28); c.stroke(); }
    c.fillStyle = e.part === 'day' || e.part === 'dawn' ? css(e.col('#3a2c22')) : '#ffcf7a';
    for (const i of [-8, -2, 4]) c.fillRect(hx + i, hy - 5.4, 3, 2.7);
    c.strokeStyle = css(rgb(e.sky.low), 0.4);
    for (let i = 0; i < 14; i++) { c.beginPath(); const y = hy + 4 + i * 1.1; c.moveTo(hx - 18 + r() * 8, y); c.lineTo(hx + 6 + r() * 14, y); c.stroke(); }
    const bank = (x: number) => 306 - 52 * Math.max(0, 1 - x / (W * 0.42)) ** 1.5 - 24 * Math.max(0, (x - W * 0.8) / (W * 0.2));
    fillBelow(e, line(W, bank), css(e.col('#3a6b45')));
    grass(e, bank, W * 1.2, 4, 12, ['#5b9350', '#83ad5c', '#3b7044'], 0, 18);
    palm(e, W * 0.07, 262, 88, 0.16, 0.02);
    palm(e, W * 0.17, 278, 66, 0.22, 0);
    palm(e, W * 0.95, 296, 72, -0.18, 0);
    return { birds: [{ y: 0.52, n: 6, size: 3, speed: 6, dir: -1 }, { y: 0.45, n: 3, size: 2.4, speed: 4, dir: 1 }], water: [206, 280] };
  },
  tea(e) {
    const { c, W, r } = e;
    hill(e, (x) => 172 - 42 * fbm(x / 90, 5, 5), '#5f8f9a', 0.72, 205, 0.7);
    hill(e, (x) => 194 - 40 * fbm(x / 74, 4, 9), '#4f8a78', 0.54, 218, 0.6);
    mist(e, 196, 18, 0.4, 7);
    const hills: [(x: number) => number, number, string][] = [
      [(x) => 222 - 32 * Math.exp(-(((x - W * 0.78) / (W * 0.3)) ** 2)) - 8 * fbm(x / 60, 2, 3), 0.3, '#6fa04f'],
      [(x) => 246 - 38 * Math.exp(-(((x - W * 0.2) / (W * 0.32)) ** 2)) - 8 * fbm(x / 60, 2, 6), 0.16, '#5f9845'],
      [(x) => 282 - 34 * Math.exp(-(((x - W * 0.72) / (W * 0.36)) ** 2)) - 5 * fbm(x / 60, 2, 8), 0.03, '#548d3f'],
    ];
    hills.forEach(([f, far, hex], i) => {
      hill(e, f, hex, far, 300, 0.12);
      // rows of bushes that follow the slope, each a line of small rounded dabs
      const gap = 3.4 + i * 1.7;
      for (let k = 0; k < 17; k++) {
        const off = 1.6 + k * gap * (1 + k * 0.035);
        for (let x = r() * 3; x < W; x += 1.35 + i * 0.5) {
          if ((x + k * 37) % (90 + i * 30) < 3 + i) continue; // footpaths
          const y = f(x) * 1 + off + Math.sin(x / 38 + k * 0.22) * 1.2;
          if (y > 304) continue;
          c.fillStyle = css(mix(e.col(hex, far), r() < 0.5 ? e.col('#24502f', far) : mix(e.col('#a9cf62', far), rgb(e.sky.sun), 0.12), 0.16 + r() * 0.3));
          c.beginPath();
          c.ellipse(x, y + (r() - 0.5) * 0.7, 1.05 + i * 0.4, 0.8 + i * 0.35, 0, 0, 7);
          c.fill();
        }
      }
      for (let k = 0; k < 7 - i; k++) {
        const x = r() * W;
        tree(e, x, f(x) + 3 + r() * 18, 9 + i * 5 + r() * 5, far, 26, '#4a7f49');
      }
    });
    cottage(e, W * 0.77, hills[0][0](W * 0.77) + 5, 9, 0.18);
    return { birds: [{ y: 0.47, n: 8, size: 3, speed: 6, dir: 1 }], drift: { y: 198, h: 18, a: 0.34 }, fireflies: [232, 296] };
  },
  snow(e) {
    const { c, W, r } = e;
    peaks(e, (x) => 186 - 34 * fbm(x / 50, 5, 14), 206, 0.68, 14);
    const main = (x: number) => 204 - 34 * fbm(x / 46, 6, 6) - 48 * Math.exp(-(((x - W * 0.62) / 58) ** 2)) - 26 * Math.exp(-(((x - W * 0.2) / 46) ** 2));
    peaks(e, main, 226, 0.34, 36);
    mist(e, 214, 18, 0.45, 8);
    const f1 = (x: number) => 230 - 14 * fbm(x / 48, 4, 4);
    hill(e, f1, '#4c7a68', 0.36, 250, 0.4);
    pines(e, f1, W * 1.1, 2.5, 8, '#386356', 0.3);
    const f2 = (x: number) => 252 - 16 * fbm(x / 60, 3, 12);
    hill(e, f2, '#6f9a5c', 0.14, 300, 0.1);
    pines(e, f2, W * 0.3, 5, 13, '#2c5746', 0.12, (x) => (noise(x / 24) > 0.5 ? 1 : 0.1), 6);
    // a stream, wide in front and thread-thin far off
    const mid = (t: number) => W * (0.47 + 0.07 * Math.sin(t * 7.5) + 0.05 * t);
    c.beginPath();
    for (let i = 0; i <= 40; i++) { const t = i / 40; c.lineTo(mid(t) - 0.4 - 13 * t ** 2, 250 + 54 * t); }
    for (let i = 40; i >= 0; i--) { const t = i / 40; c.lineTo(mid(t) + 0.4 + 13 * t ** 2, 250 + 54 * t); }
    c.fillStyle = fade(c, 250, 304, css(mix(rgb(e.sky.low), [255, 255, 255], 0.2), 0.95), css(e.col('#6fa9c4', 0.1)));
    c.fill();
    for (let i = 0; i < W * 1.6; i++) {
      const x = r() * W;
      const y = f2(x) + 5 + r() * 46;
      c.fillStyle = css(e.col(['#8fb36a', '#5f8c54', '#b9c777', '#e9e2f0', '#d8a4c4'][(r() * 5) | 0], 0.05), 0.75);
      if (Math.abs(x - mid(Math.max(0, (y - 250) / 54))) > 1 + 15 * Math.max(0, (y - 250) / 54) ** 2) c.fillRect(x, y, 0.8, 0.8 + r());
    }
    cottage(e, W * 0.3, f2(W * 0.3) + 13, 9, 0.05);
    const near = (x: number) => 306 - 20 * Math.max(0, (x - W * 0.7) / (W * 0.3)) - 14 * Math.max(0, 1 - x / (W * 0.2));
    pines(e, near, W * 0.16, 16, 34, '#1f4639', 0, (x) => (x > W * 0.74 || x < W * 0.14 ? 1 : 0), 4);
    return { birds: [{ y: 0.46, n: 5, size: 3.2, speed: 6, dir: 1 }], drift: { y: 216, h: 18, a: 0.36 } };
  },
  meadow(e) {
    const { c, W, r } = e;
    hill(e, (x) => 184 - 26 * fbm(x / 92, 4, 17), '#7c9db0', 0.72, 206, 0.6);
    hill(e, (x) => 204 - 26 * fbm(x / 70, 4, 21), '#6a9a78', 0.5, 226, 0.5);
    const f0 = (x: number) => 222 - 18 * fbm(x / 80, 3, 4);
    hill(e, f0, '#86ad63', 0.28, 250, 0.2);
    for (let i = 0; i < W / 9; i++) { const x = r() * W; tree(e, x, f0(x) + 2 + r() * 7, 6 + r() * 7, 0.34, 18); }
    const f1 = (x: number) => 246 - 22 * Math.exp(-(((x - W * 0.74) / (W * 0.28)) ** 2)) - 6 * fbm(x / 50, 2, 9);
    hill(e, f1, '#92b862', 0.08, 304, 0.05);
    // the path to the tree
    c.strokeStyle = css(e.col('#dcc79a', 0.08), 0.85);
    for (let i = 0; i < 34; i++) { const t = i / 34; c.lineWidth = 0.7 + t * 5; c.beginPath(); const p = (q: number) => W * (0.73 - 0.24 * q + 0.09 * Math.sin(q * 4.2)); c.moveTo(p(t), 229 + 72 * t); c.lineTo(p(t + 0.035), 229 + 72 * (t + 0.035)); c.stroke(); }
    tree(e, W * 0.76, f1(W * 0.76) + 3, 52, 0.02, 460, '#5a964b');
    c.fillStyle = css(e.col('#254a35'), 0.25);
    c.beginPath(); c.ellipse(W * 0.76 + 3, f1(W * 0.76) + 4, 20, 2.4, 0, 0, 7); c.fill();
    grass(e, (x) => f1(x) + 4, W * 2.4, 1.5, 5, ['#7fa852', '#a8c76a', '#5f9048'], 0.06, 40);
    grass(e, () => 288, W * 2.2, 6, 17, ['#5f9048', '#8fb95a', '#477a42'], 0, 18);
    for (let i = 0; i < W * 1.15; i++) {
      const t = r();
      const x = r() * W;
      const y = f1(x) + 8 + t ** 1.3 * 56;
      if (y > 300) continue;
      c.fillStyle = css(e.col(['#f4d35e', '#ffffff', '#e8788a', '#b48ee0', '#f4a259'][(r() * 5) | 0]), 0.95);
      c.beginPath();
      c.arc(x, y - t * 6, 0.45 + t * 1.05, 0, 7);
      c.fill();
    }
    return { birds: [{ y: 0.48, n: 6, size: 3.2, speed: 7, dir: -1 }, { y: 0.56, n: 3, size: 2.2, speed: 4, dir: -1 }], fireflies: [236, 294] };
  },
};

export const SCENE_IDS = Object.keys(SCENES) as SceneId[];

/** A different view each day, the same all day, never the same two days running. */
export function sceneOfDay(d: Date): SceneId {
  const day = Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400_000);
  return SCENE_IDS[((day % 7) * 3) % 7];
}

/** Paints the still part and returns what should move. The canvas transform must already make the height 300. */
export function paint(c: CanvasRenderingContext2D, W: number, id: SceneId, now: Date): Moving {
  const part = partOfDay(now);
  const s = SKIES[part];
  const tint = rgb(s.tint);
  const haze = rgb(s.haze);
  const e: Env = { c, W, part, sky: s, r: rng(id.length * 977 + id.charCodeAt(0) * 31), col: (hex, far = 0) => mix(mix(rgb(hex), tint, s.k), haze, far) };
  const h = now.getHours() + now.getMinutes() / 60;
  // The sun crosses from 5:00 to 19:30 and the moon through the night, kept clear of the greeting on the left
  const t = Math.min(1, Math.max(0, part === 'night' ? ((h < 12 ? h + 24 : h) - 19.5) / 9.5 : (h - 5) / 14.5));
  sky(e, W * (0.7 + 0.2 * t), 142 - 62 * Math.sin(Math.PI * t));
  return SCENES[id](e);
}
