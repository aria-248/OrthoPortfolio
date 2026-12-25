import { cx } from '@/lib/util';
import { FIGURE, SHAPES } from './body';

export function shade(n: number, max: number): 0 | 1 | 2 | 3 | 4 {
  if (!n) return 0;
  return Math.min(4, Math.max(1, Math.ceil((n / max) * 4))) as 1 | 2 | 3 | 4;
}
/** One colour, light to strong */
export const FILL = ['rgb(var(--surface))', 'color-mix(in srgb, rgb(var(--h-case)) 28%, rgb(var(--surface)))', 'color-mix(in srgb, rgb(var(--h-case)) 52%, rgb(var(--surface)))', 'color-mix(in srgb, rgb(var(--h-case)) 76%, rgb(var(--surface)))', 'rgb(var(--h-case))'];

export function BodyMap({ counts, selected, onPick, picker }: { counts: Record<string, number>; selected?: string; onPick: (region: string) => void; /** Every part can be tapped, and no counts are shown */ picker?: boolean }) {
  const max = Math.max(1, ...Object.keys(SHAPES).map((k) => counts[k] ?? 0));
  return (
    <svg viewBox="24 8 192 508" className={cx('mx-auto w-auto', picker ? 'h-[25rem] max-h-[55vh]' : 'h-[30rem] max-h-[70vh]')} role="group" aria-label={picker ? 'Parts of the body' : 'Operations by part of the body. Tap a part to list its operations.'}>
      {/* the figure */}
      <g fill="rgb(var(--raised))" stroke="rgb(var(--raised))" strokeLinejoin="round" strokeLinecap="round">
        {FIGURE.map(([d, w, fill]) => <path key={d} d={d} strokeWidth={w} fill={fill ? undefined : 'none'} />)}
      </g>
      {Object.entries(SHAPES).map(([name, s]) => {
        const n = counts[name] ?? 0;
        const on = picker || n > 0;
        const here = selected === name;
        return (
          <g
            key={name}
            role="button"
            tabIndex={on ? 0 : -1}
            aria-disabled={!on}
            aria-label={picker ? name : `${name}: ${n} operation${n === 1 ? '' : 's'}`}
            aria-pressed={picker ? here : undefined}
            onClick={() => on && onPick(name)}
            onKeyDown={(e) => on && (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onPick(name))}
            className={cx(on ? 'cursor-pointer' : '', 'transition-opacity hover:opacity-85')}
            fill={picker ? FILL[here ? 4 : 1] : FILL[shade(n, max)]}
            stroke={here ? 'rgb(var(--ink))' : on ? 'rgb(var(--h-case))' : 'rgb(var(--line))'}
            strokeWidth={here ? 3 : 1.5}
          >
            <title>{picker ? name : `${name}: ${n}`}</title>
            {/* a wider, unseen edge makes small joints easy to tap */}
            {on && [undefined, 'matrix(-1 0 0 1 240 0)'].slice(0, s.both ? 2 : 1).map((t) => <path key={t ?? 'l'} d={s.d} transform={t} fill="none" stroke="transparent" strokeWidth="11" pointerEvents="stroke" />)}
            <path d={s.d} />
            {s.both && <path d={s.d} transform="matrix(-1 0 0 1 240 0)" />}
          </g>
        );
      })}
    </svg>
  );
}
