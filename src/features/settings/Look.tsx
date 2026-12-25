import { Check } from 'lucide-react';
import type { ReactNode } from 'react';
import { useApp } from '@/app/state';
import { useNow } from '@/components/brand';
import { resolveScene, Scenery } from '@/components/scenery/Scenery';
import { Segmented, Select } from '@/components/ui';
import { LOOKS, type LookKey, type SceneKey } from '@/domain/settings';
import { cx, formatDate } from '@/lib/util';

export function Row({ label, children, help }: { label: string; children: ReactNode; help?: ReactNode }) {
  return (
    <div className="space-y-2">
      <p className="font-semibold">{label}</p>
      {children}
      {help && <p className="text-sm text-muted">{help}</p>}
    </div>
  );
}

const SCENES: [SceneKey, string][] = [['daily', 'A new one each day'], ['lake', 'Mountain lake'], ['mist', 'Misty hills'], ['shore', 'Quiet shore'], ['backwater', 'Backwaters'], ['tea', 'Tea gardens'], ['snow', 'Snow peaks'], ['meadow', 'Meadow'], ['plain', 'Plain colour']];

export function LookPicker() {
  const { settings: s, updateSettings } = useApp();
  const now = useNow();
  // Daylight shows the views best
  const noon = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 11);
  const dark = document.documentElement.classList.contains('dark') ? 1 : 0;
  const box = (on: boolean) => cx('overflow-hidden rounded-2xl border-2 bg-surface text-left', on ? 'border-ink' : 'border-line');
  return (
    <div className="space-y-6">
      <Row label="View on the Today screen" help="Every view follows the clock, from sunrise to a night sky.">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3" role="radiogroup" aria-label="View on the Today screen">
          {SCENES.map(([k, label]) => {
            const id = resolveScene(k, now);
            return (
              <button key={k} type="button" role="radio" aria-checked={s.scene === k} onClick={() => void updateSettings({ scene: k })} className={box(s.scene === k)}>
                <span className="relative block h-24 bg-accent">{id && <Scenery scene={id} now={noon} still className="absolute inset-0" />}</span>
                <span className="flex items-center justify-between px-3 py-2 font-semibold">{label}{s.scene === k && <Check size={18} />}</span>
              </button>
            );
          })}
        </div>
      </Row>
      <Row label="Colours">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Colours">
          {(Object.keys(LOOKS) as LookKey[]).map((k) => {
            const l = LOOKS[k];
            return (
              <button key={k} type="button" role="radio" aria-checked={s.look === k} onClick={() => void updateSettings({ look: k })} className={box(s.look === k)}>
                <span className="flex h-16 items-end gap-2 p-3" style={{ background: `rgb(${l.bg[dark]})` }} aria-hidden>
                  <span className="h-9 w-9 rounded-full" style={{ background: `rgb(${l.accent[dark]})` }} />
                  <span className="h-6 w-6 rounded-lg" style={{ background: `rgb(${l.spark[dark]})` }} />
                  <span className="h-4 flex-1 rounded-full" style={{ background: `rgb(${l.raised[dark]})` }} />
                </span>
                <span className="flex items-center justify-between px-3 py-2 font-semibold">{l.label}{s.look === k && <Check size={18} />}</span>
              </button>
            );
          })}
        </div>
      </Row>
    </div>
  );
}

export function LookSettings() {
  const { settings: s, updateSettings } = useApp();
  return (
    <div className="space-y-8">
      <Row label="Light or dark"><Segmented label="Light or dark" value={s.theme} onChange={(theme) => void updateSettings({ theme })} options={[{ value: 'system', label: 'Same as device' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} /></Row>
      <LookPicker />
      <Row label="Text size"><Segmented label="Text size" value={s.fontScale} onChange={(fontScale) => void updateSettings({ fontScale })} options={[{ value: 'sm', label: 'Small' }, { value: 'md', label: 'Normal' }, { value: 'lg', label: 'Large' }, { value: 'xl', label: 'Largest' }]} /></Row>
      <Row label="Spacing in lists"><Segmented label="Spacing in lists" value={s.density} onChange={(density) => void updateSettings({ density })} options={[{ value: 'comfortable', label: 'Roomy' }, { value: 'compact', label: 'Compact' }]} /></Row>
      <Row label="Dates">
        <Select aria-label="Date format" value={s.dateFormat} onChange={(e) => void updateSettings({ dateFormat: e.target.value as typeof s.dateFormat })} className="max-w-xs">
          {(['DD MMM YYYY', 'DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD'] as const).map((f) => <option key={f} value={f}>{formatDate('2026-03-14', f)}</option>)}
        </Select>
      </Row>
      <Row label="Time"><Segmented label="Time format" value={s.timeFormat} onChange={(timeFormat) => void updateSettings({ timeFormat })} options={[{ value: '24h', label: '24-hour' }, { value: '12h', label: '12-hour' }]} /></Row>
    </div>
  );
}
