import { ArrowDown, ArrowUp, Check } from 'lucide-react';
import { useApp } from '@/app/state';
import { Tile } from '@/components/brand';
import { MODULES } from '@/domain/modules';
import { HOME_BLOCKS, type HomeBlock } from '@/domain/settings';
import type { RecordType } from '@/domain/types';
import { cx } from '@/lib/util';
import { QUICK_LABEL } from '@/features/today/Today';

const QUICK: RecordType[] = ['case', 'clinical', 'research', 'cpd', 'teaching', 'achievement', 'audit', 'plan', 'task', 'technique', 'document'];

export function HomeSettings() {
  const { settings: s, updateSettings } = useApp();
  const order = [...s.homeBlocks, ...HOME_BLOCKS.map((b) => b.id).filter((b) => !s.homeBlocks.includes(b))];
  const move = (id: HomeBlock, by: number) => {
    const l = [...s.homeBlocks];
    const i = l.indexOf(id);
    l.splice(i, 1);
    l.splice(i + by, 0, id);
    void updateSettings({ homeBlocks: l });
  };
  const arrow = 'flex h-11 w-11 items-center justify-center rounded-xl hover:bg-raised disabled:opacity-25';
  return (
    <div className="space-y-10">
      <section className="space-y-3">
        <h2 className="text-xl font-bold">Quick buttons</h2>
        <p className="text-muted">Choose up to six.</p>
        <div className="flex flex-wrap gap-2">
          {QUICK.map((t) => {
            const on = s.quickActions.includes(t);
            return (
              <button key={t} type="button" aria-pressed={on} disabled={!on && s.quickActions.length >= 6} onClick={() => void updateSettings({ quickActions: on ? s.quickActions.filter((x) => x !== t) : [...s.quickActions, t] })} className={cx('flex h-12 items-center gap-2 rounded-full border-2 pl-2 pr-4 font-semibold disabled:opacity-45', on ? 'border-ink bg-surface' : 'border-line')}>
                <Tile type={t} size="sm" className="!rounded-full" />{QUICK_LABEL[t] ?? MODULES[t].label}{on && <Check size={16} />}
              </button>
            );
          })}
        </div>
      </section>
      <section className="space-y-3">
        <h2 className="text-xl font-bold">Cards</h2>
        <ul className="divide-y divide-line rounded-3xl border border-line bg-surface">
          {order.map((id) => {
            const b = HOME_BLOCKS.find((x) => x.id === id);
            if (!b) return null;
            const i = s.homeBlocks.indexOf(id);
            return (
              <li key={id} className="flex items-center gap-1 py-2 pl-4 pr-2">
                <label className="flex flex-1 cursor-pointer items-center gap-3 py-1">
                  <input type="checkbox" className="h-5 w-5 accent-[rgb(var(--accent))]" checked={i >= 0} onChange={() => void updateSettings({ homeBlocks: i >= 0 ? s.homeBlocks.filter((x) => x !== id) : [...s.homeBlocks, id] })} />
                  <span><span className="font-semibold">{b.label}</span><span className="block text-sm text-muted">{b.about}</span></span>
                </label>
                <button type="button" aria-label={`Move ${b.label} up`} disabled={i <= 0} onClick={() => move(id, -1)} className={arrow}><ArrowUp size={19} /></button>
                <button type="button" aria-label={`Move ${b.label} down`} disabled={i < 0 || i === s.homeBlocks.length - 1} onClick={() => move(id, 1)} className={arrow}><ArrowDown size={19} /></button>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
