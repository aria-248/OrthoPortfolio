import { readFileSync } from 'node:fs';
import { SCENE_IDS, sceneOfDay, SKIES } from '@/components/scenery/paint';
import { LOOKS, mergeSettings } from '@/domain/settings';

const lum = (rgb: number[]) => rgb.map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const n = (s: string) => s.split(' ').map(Number);
const hex = (s: string) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
const css = readFileSync('src/index.css', 'utf8');
const vars = [css.slice(css.indexOf(':root {'), css.indexOf('.dark {')), css.slice(css.indexOf('.dark {'), css.indexOf("[data-density='compact']"))].map((b) => Object.fromEntries([...b.matchAll(/--([\w-]+): (\d+ \d+ \d+)/g)].map((m) => [m[1], n(m[2])])));

describe('every look is readable (WCAG AA)', () => {
  for (const [key, l] of Object.entries(LOOKS)) for (const i of [0, 1])
    it(`${key} ${i ? 'dark' : 'light'}`, () => {
      const v = vars[i];
      for (const bg of [n(l.bg[i]), n(l.surface[i]), n(l.raised[i])]) {
        expect(ratio(v.ink, bg)).toBeGreaterThan(7);
        for (const t of ['muted', 'danger', 'warn', 'ok']) expect(ratio(v[t], bg), `${t} on ${bg}`).toBeGreaterThan(4.5);
        expect(ratio(n(l.accent[i]), bg), 'accent text').toBeGreaterThan(4.5);
      }
      for (const c of [l.accent, l.spark]) expect(ratio(n(c[i]), v['accent-ink'])).toBeGreaterThan(4.5);
      for (const [k, c] of Object.entries(v)) if (k.startsWith('h-')) {
        expect(ratio(c, v['tile-ink']), k).toBeGreaterThan(4.5);
        expect(ratio(c, n(l.surface[i])), k).toBeGreaterThan(3);
      }
    });
  it('words on every sky are readable', () => {
    for (const s of Object.values(SKIES)) for (const bg of [s.top, s.upper]) expect(ratio(hex(s.ink), hex(bg))).toBeGreaterThan(4.5);
  });
  it('shows a different view each day, and all seven within a week', () => {
    const week = Array.from({ length: 7 }, (_, i) => sceneOfDay(new Date(2026, 11, 25 + i)));
    expect(new Set(week).size).toBe(SCENE_IDS.length);
    expect(sceneOfDay(new Date(2026, 11, 25, 6))).toBe(sceneOfDay(new Date(2026, 11, 25, 23)));
  });
  it('moves an untouched older layout to the new one, and keeps a chosen one', () => {
    const old = mergeSettings({ scene: 'city', homeBlocks: ['plan', 'inbox', 'aim', 'next', 'lookback', 'week'], quickActions: ['case', 'plan', 'research', 'cpd', 'audit', 'achievement'], fontScale: 'lg' } as never);
    expect(old).toMatchObject({ scene: 'daily', homeBlocks: ['next', 'plan', 'lookback'], fontScale: 'lg' });
    expect(mergeSettings({ homeBlocks: ['aim', 'week', 'next'], scene: 'plain' } as never)).toMatchObject({ homeBlocks: ['week', 'next'], scene: 'plain' });
    expect(mergeSettings(undefined).fontScale).toBe('sm');
  });
});
