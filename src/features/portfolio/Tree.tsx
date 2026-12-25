import { useMemo } from 'react';
import { rng } from '@/components/scenery/paint';
import { hue } from '@/components/brand';
import type { RecordType } from '@/domain/types';
import { cx } from '@/lib/util';

export interface Branch { id: string; label: string; type: RecordType; count: number }

/** Where each branch ends, and the path to it from the trunk */
const SPOT: Record<string, { x: number; y: number; d: string }> = {
  clinical: { x: 62, y: 246, d: 'M176 296C160 262 116 262 74 250' },
  audit: { x: 54, y: 158, d: 'M176 262C158 214 104 208 66 168' },
  research: { x: 114, y: 80, d: 'M178 226C168 166 146 136 122 96' },
  cases: { x: 200, y: 56, d: 'M181 218C184 150 194 116 199 76' },
  teaching: { x: 292, y: 98, d: 'M183 232C200 176 248 160 284 112' },
  cpd: { x: 306, y: 186, d: 'M184 266C214 222 262 224 296 192' },
  achievements: { x: 298, y: 268, d: 'M184 300C212 270 256 282 288 270' },
};
const MOST = 34;

/** The whole record as a tree: a leaf for each entry, and blossom for achievements. Tap a branch to open it. */
export function Tree({ branches, roots, onOpen }: { branches: Branch[]; roots: { label: string; count: number }; onOpen: (id: string) => void }) {
  const leaves = useMemo(
    () =>
      Object.fromEntries(
        branches.map((b) => {
          const s = SPOT[b.id];
          const r = rng(b.id.length * 71 + b.id.charCodeAt(1));
          const n = Math.min(MOST, b.count);
          const spread = 17 + Math.min(22, n * 0.75);
          return [b.id, Array.from({ length: n }, (_, i) => {
            // sunflower spacing keeps leaves apart however many there are
            const q = Math.sqrt((i + 0.6) / Math.max(n, 5));
            const a = i * 2.39996 + r();
            return { x: s.x + Math.cos(a) * q * spread * 1.15, y: s.y + Math.sin(a) * q * spread * 0.88, a: (a * 180) / Math.PI + 90 * r(), o: 0.62 + r() * 0.38, k: (n < 8 ? 1.25 : 0.85) + r() * 0.4 };
          })];
        }),
      ),
    [branches],
  );
  const wood = 'rgb(var(--wood))';
  return (
    <svg viewBox="0 0 360 420" className="mx-auto block w-full max-w-[30rem]" role="group" aria-label="Your record as a tree. Tap a branch to open it.">
      <ellipse cx="180" cy="372" rx="118" ry="9" fill="rgb(var(--raised))" />
      <g fill="none" stroke={wood} strokeLinecap="round">
        <path d="M180 374C176 336 182 300 180 214" strokeWidth="13" />
        <path d="M172 368C156 376 142 374 124 384M188 368C204 376 220 374 236 385M180 370C180 380 176 386 172 392" strokeWidth="4.5" />
        {branches.map((b) => <path key={b.id} d={SPOT[b.id].d} strokeWidth={b.count ? 4.6 : 3} opacity={b.count ? 1 : 0.5} />)}
        {/* twigs */}
        <path d="M118 214q-14-14-12-26M150 142q10-14 6-28M194 128q14-10 14-24M236 172q2-18-8-28M250 224q14 6 22 20M116 258q-10 10-22 12" strokeWidth="2" opacity=".8" />
      </g>
      {branches.map((b) => {
        const s = SPOT[b.id];
        const w = Math.max(b.label.length * 6.7, 40) + (b.count ? 34 : 18);
        const ly = s.y + 34 + Math.min(12, b.count * 0.4);
        return (
          <g key={b.id} role="button" tabIndex={0} aria-label={`${b.label} ${b.count} ${b.count === 1 ? 'entry' : 'entries'}`} style={hue(b.type)} className="cursor-pointer transition-opacity hover:opacity-85" onClick={() => onOpen(b.id)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onOpen(b.id))}>
            <circle cx={s.x} cy={s.y} r="44" fill="transparent" />
            <g className="sway" style={{ transformOrigin: `${s.x}px ${s.y + 40}px`, animationDelay: `${-s.x / 40}s` }}>
              {!b.count && [0, 1, 2].map((i) => <circle key={i} cx={s.x - 9 + i * 9} cy={s.y + (i === 1 ? -8 : 0)} r="3" fill="none" stroke="rgb(var(--h))" strokeWidth="1.6" />)}
              {leaves[b.id].map((l, i) =>
                b.type === 'achievement' ? (
                  <g key={i} transform={`translate(${l.x} ${l.y}) rotate(${l.a}) scale(${l.k})`} fill="rgb(var(--h))" opacity={l.o}>
                    {[0, 72, 144, 216, 288].map((p) => <ellipse key={p} cx="0" cy="-4.3" rx="2.7" ry="4" transform={`rotate(${p})`} />)}
                    <circle r="1.9" fill="rgb(var(--surface))" />
                  </g>
                ) : (
                  <path key={i} transform={`translate(${l.x} ${l.y}) rotate(${l.a}) scale(${l.k})`} d="M0 7C-5.4 3-5.4-4 0-8 5.4-4 5.4 3 0 7z" fill="rgb(var(--h))" opacity={l.o} />
                ),
              )}
            </g>
            <rect x={s.x - w / 2} y={ly - 11} width={w} height="22" rx="11" fill="rgb(var(--surface))" stroke="rgb(var(--line))" />
            <text x={s.x} y={ly + 4} textAnchor="middle" fontSize="12" fontWeight="600" fill="rgb(var(--ink))">{b.label}{b.count > 0 && ' '}{b.count > 0 && <tspan dx="2" fill="rgb(var(--h))" fontWeight="700">{b.count}</tspan>}</text>
          </g>
        );
      })}
      <g role="button" tabIndex={0} aria-label={`${roots.label} ${roots.count} ${roots.count === 1 ? 'entry' : 'entries'}`} style={hue('document')} className={cx('cursor-pointer hover:opacity-85')} onClick={() => onOpen('documents')} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onOpen('documents'))}>
        <rect x="112" y="391" width="136" height="24" rx="12" fill="rgb(var(--surface))" stroke="rgb(var(--line))" />
        <text x="180" y="407" textAnchor="middle" fontSize="12" fontWeight="600" fill="rgb(var(--ink))">{roots.label}{roots.count > 0 && ' '}{roots.count > 0 && <tspan dx="2" fill="rgb(var(--h))" fontWeight="700">{roots.count}</tspan>}</text>
      </g>
    </svg>
  );
}
