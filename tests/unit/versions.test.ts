import { fillSlots, keepTimes } from '@/services/sync/retention';
import { FakeGoogle } from './fake-google';

const H = 3600_000, D = 24 * H;

describe('which versions are kept', () => {
  it('always has latest, hour, day, 2 days, week and month versions close to their age', () => {
    let list: number[] = [];
    const start = Date.UTC(2026, 0, 1);
    for (let t = start; t < start + 80 * D; t += 7 * 60_000) {
      const hour = new Date(t).getUTCHours();
      if (hour < 6) continue; // asleep
      const keep = keepTimes([...list, t], t);
      list = [...list, t].filter((x) => keep.has(x));
      expect(list.length).toBeLessThanOrEqual(40);
      if (t - start > 45 * D && Math.floor(t / H) % 5 === 0) {
        const s = Object.fromEntries(fillSlots(list.map((x) => ({ t: x })), t).map((x) => [x.id, (t - x.version!.t) / H]));
        expect(s.latest).toBe(0);
        expect(s.hour).toBeLessThan(12);
        expect(s.day).toBeLessThan(24 + 33);
        expect(s.days2).toBeLessThan(48 + 33);
        expect(s.week).toBeLessThan(7 * 24 + 7 * 24);
        expect(s.month).toBeLessThan(30 * 24 + 14 * 24);
      }
    }
  });
  it('the Drive script keeps exactly the same versions as the app', () => {
    const g = new FakeGoogle('k');
    const now = Date.UTC(2026, 11, 24);
    for (let round = 0; round < 40; round++) {
      const times = Array.from({ length: 60 }, () => now - Math.floor(Math.random() ** 3 * 120 * D));
      const theirs = g.run<Record<string, boolean>>(`keepTimes_(${JSON.stringify(times)}, ${now})`);
      expect(Object.keys(theirs).map(Number).sort()).toEqual([...keepTimes(times, now)].sort());
    }
  });
  it('stops tidying up when most entries suddenly disappear', () => {
    const g = new FakeGoogle('k');
    let now = Date.UTC(2026, 0, 1);
    g.now = () => now;
    let base: string | null = null;
    const push = (count: number) => (base = JSON.parse(g.post(JSON.stringify({ key: 'k', action: 'push', base, payload: '{}', name: 'v', count }))).id);
    for (let i = 0; i < 20; i++) { push(100); now += 60_000; }
    const before = g.live('Versions').length;
    for (let i = 0; i < 10; i++) { push(5); now += 60_000; }
    expect(g.live('Versions').length).toBe(before + 10);
  });
});
