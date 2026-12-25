import { useEffect, useRef } from 'react';
import type { SceneId, SceneKey } from '@/domain/settings';
import { cx } from '@/lib/util';
import { paint, partOfDay, rng, sceneOfDay, SKIES, type Moving } from './paint';

export const resolveScene = (k: SceneKey, now: Date): SceneId | null => (k === 'plain' ? null : k === 'daily' ? sceneOfDay(now) : k);

/** One seagull stroke. `flap` runs from -1 to 1. */
function bird(c: CanvasRenderingContext2D, x: number, y: number, s: number, flap: number) {
  const w = s * (1 - 0.16 * Math.abs(flap));
  const lift = s * 0.42 * flap;
  c.moveTo(x - w, y - lift);
  c.quadraticCurveTo(x - w * 0.42, y - lift * 0.4 - s * 0.32, x, y);
  c.quadraticCurveTo(x + w * 0.42, y - lift * 0.4 - s * 0.32, x + w, y - lift);
}

function animate(c: CanvasRenderingContext2D, W: number, m: Moving, sec: number, night: boolean, ink: string, light: string) {
  c.clearRect(0, 0, W, 300);
  if (m.drift) {
    // two slow banks of mist, crossing
    for (let i = 0; i < 4; i++) {
      const w = 90 + i * 26;
      const x = ((sec * (1.1 + i * 0.35) + i * W * 0.37) % (W + w * 2)) - w;
      c.save();
      c.translate(i % 2 ? W - x : x, m.drift.y + (i - 1.5) * m.drift.h * 0.3);
      c.scale(1, (m.drift.h * 0.62) / w);
      const g = c.createRadialGradient(0, 0, 0, 0, 0, w);
      g.addColorStop(0, light.replace('A', String(m.drift.a)));
      g.addColorStop(1, light.replace('A', '0'));
      c.fillStyle = g;
      c.fillRect(-w, -w, w * 2, w * 2);
      c.restore();
    }
  }
  if (m.water) {
    const r = rng(41);
    const [a, b] = m.water;
    c.lineCap = 'round';
    for (let i = 0; i < W * 0.16; i++) {
      const t = r();
      const x = r() * W;
      const p = r() * 6.3;
      const glint = Math.sin(sec * (0.5 + r() * 0.6) + p);
      if (glint < 0.25) continue;
      c.strokeStyle = light.replace('A', String((glint - 0.25) * 0.75));
      c.lineWidth = 0.35 + t * 0.6;
      const y = a + (b - a) * t ** 1.3;
      const L = 2 + t * 9;
      c.beginPath();
      c.moveTo(x - L * glint * 0.5 + Math.sin(sec * 0.3 + p) * 2, y);
      c.lineTo(x + L * glint * 0.5 + Math.sin(sec * 0.3 + p) * 2, y);
      c.stroke();
    }
  }
  if (m.boat) {
    const s = m.boat.size;
    c.save();
    c.translate(((W * m.boat.x + sec * (m.boat.kind === 'sail' ? 0.9 : 0.35) + 20) % (W + 40)) - 20, m.boat.y + Math.sin(sec * 0.9) * 0.5);
    c.rotate(Math.sin(sec * 0.7) * 0.025);
    c.fillStyle = night ? '#0b1730' : '#3a2f2c';
    c.beginPath();
    c.moveTo(-s / 2, -1.6); c.quadraticCurveTo(0, 2.6, s / 2, -1.8); c.lineTo(s * 0.4, 0.8); c.quadraticCurveTo(0, 2.4, -s * 0.38, 0.9); c.fill();
    if (m.boat.kind === 'sail') {
      c.fillStyle = night ? '#c9d3ea' : '#fffaf0';
      c.beginPath(); c.moveTo(0.4, -s * 1.25); c.lineTo(0.4, -2.4); c.lineTo(-s * 0.42, -2.4); c.fill();
      c.beginPath(); c.moveTo(1.2, -s * 1.05); c.lineTo(1.2, -2.6); c.lineTo(s * 0.36, -2.6); c.fill();
    } else {
      c.beginPath(); c.arc(-0.6, -4.6, 0.95, 0, 7); c.fill();
      c.fillRect(-1.5, -3.8, 1.9, 2.8);
      c.strokeStyle = c.fillStyle;
      c.lineWidth = 0.4;
      c.beginPath(); c.moveTo(-0.4, -2.6); c.lineTo(4.6, 0.8 + Math.sin(sec * 0.8) * 0.7); c.stroke();
    }
    c.restore();
  }
  // birds rest at night
  if (!night) {
    c.strokeStyle = ink;
    c.lineCap = 'round';
    m.birds.forEach((f, k) => {
      const r = rng(97 + k * 13);
      const span = W + 150;
      const lead = ((sec * f.speed + k * span * 0.45 + W * 0.35) % span) - 75;
      c.lineWidth = 0.32 * f.size ** 0.5;
      c.beginPath();
      for (let i = 0; i < f.n; i++) {
        const side = i % 2 ? 1 : -1;
        const back = Math.ceil(i / 2);
        const x = lead - back * f.size * 3.1 - r() * 5 + Math.sin(sec * 0.3 + i) * 1.6;
        const y = 300 * f.y + side * back * f.size * 1.15 + r() * 4 + Math.sin(sec * 0.22 + k * 2) * 5 + Math.sin(sec * 0.5 + i * 1.7) * 1.2;
        // a few beats, then a glide
        const beat = Math.sin(sec * 0.45 + i * 0.35) > -0.15 ? Math.sin(sec * (6.2 + r() * 1.4) + i) : 0.28;
        bird(c, f.dir > 0 ? x : W - x, y, f.size, beat);
      }
      c.stroke();
    });
  } else if (m.fireflies) {
    const r = rng(7);
    for (let i = 0; i < 22; i++) {
      const p = r() * 6.3;
      const a = Math.max(0, Math.sin(sec * (0.6 + r() * 0.5) + p));
      const x = r() * W + Math.sin(sec * 0.25 + p) * 9;
      const y = m.fireflies[0] + r() * (m.fireflies[1] - m.fireflies[0]) + Math.cos(sec * 0.3 + p) * 5;
      c.fillStyle = `rgba(255,226,140,${a * 0.22})`;
      c.beginPath(); c.arc(x, y, 2.6, 0, 7); c.fill();
      c.fillStyle = `rgba(255,240,180,${a})`;
      c.beginPath(); c.arc(x, y, 0.6, 0, 7); c.fill();
    }
  }
}

/** The view behind the greeting, or a still thumbnail of it. Decorative, so hidden from screen readers. */
export function Scenery({ scene, now, still, className }: { scene: SceneId; now: Date; still?: boolean; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLCanvasElement>(null);
  const front = useRef<HTMLCanvasElement>(null);
  const part = partOfDay(now);
  // Repaint when the light changes, not every minute
  const tick = `${localKey(now)}-${Math.floor((now.getHours() * 60 + now.getMinutes()) / 15)}`;

  useEffect(() => {
    const el = box.current;
    const b = back.current?.getContext('2d');
    const f = front.current?.getContext('2d');
    if (!el || !b) return;
    let raf = 0;
    let size = '';
    let W = 0;
    let moving: Moving | null = null;
    let last = 0;
    let visible = true;
    const calm = still || matchMedia('(prefers-reduced-motion: reduce)').matches;
    const s = SKIES[part];
    const light = part === 'night' ? 'rgba(170,196,240,A)' : part === 'dusk' ? 'rgba(255,214,186,A)' : 'rgba(255,255,255,A)';
    const ink = part === 'dusk' ? 'rgba(34,20,52,.85)' : 'rgba(38,48,66,.75)';
    const frame = (t: number) => {
      raf = 0;
      if (!visible || document.hidden || !moving || !f) return;
      if (t - last > 45) {
        last = t;
        animate(f, W, moving, t / 1000 + 20, part === 'night', ink, light);
      }
      if (!calm) raf = requestAnimationFrame(frame);
    };
    const go = () => {
      if (!raf && !still) raf = requestAnimationFrame(frame);
    };
    const draw = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (!w || !h || size === `${w}x${h}`) return;
      size = `${w}x${h}`;
      const dpr = Math.min(still ? 2 : 2.5, window.devicePixelRatio || 1);
      W = (w * 300) / h;
      for (const c of [b, f]) {
        if (!c) continue;
        // The moving layer needs less sharpness, which saves battery
        const k = c === f ? Math.min(dpr, 1.75) : dpr;
        c.canvas.width = Math.round(w * k);
        c.canvas.height = Math.round(h * k);
        c.setTransform((h * k) / 300, 0, 0, (h * k) / 300, 0, 0);
      }
      moving = paint(b, W, scene, now);
      last = 0;
      go();
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(el);
    const io = new IntersectionObserver(([x]) => ((visible = x.isIntersecting), go()));
    io.observe(el);
    document.addEventListener('visibilitychange', go);
    el.style.background = s.upper;
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', go);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, tick, still]);

  return (
    <div ref={box} aria-hidden className={cx('overflow-hidden', className)}>
      <canvas ref={back} className="absolute inset-0 h-full w-full" />
      {!still && <canvas ref={front} className="absolute inset-0 h-full w-full" />}
    </div>
  );
}

const localKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
