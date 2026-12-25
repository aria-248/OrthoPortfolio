import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useApp } from '@/app/state';
import { db } from '@/db/db';
import { addTaxonomyItem, createRecord } from '@/db/repo';
import { Button, Field, Input, PageHeader } from '@/components/ui';
import { DEFAULT_COUNTRIES } from '@/domain/seed';
import { cx } from '@/lib/util';
import { ListSettings } from '@/features/settings/Settings';
import { AimFields } from './Aim';

/** Shown the first time Career is opened. Nothing here is asked anywhere else. */
export function CareerSetup() {
  const { settings, updateSettings } = useApp();
  const [chosen, setChosen] = useState<string[]>(settings.profile.destinations);
  const [other, setOther] = useState('');
  const [aim, setAim] = useState(settings.aim);
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true);
    for (const c of chosen) {
      await addTaxonomyItem('country', c);
      if (!(await db.records.where('type').equals('pathway').filter((r) => r.data.country === c && !r.deletedAt).count())) await createRecord('pathway', { country: c, goal: 'Exploring', status: 'Researching' });
    }
    await updateSettings({ aim, careerSetup: true, profile: { ...settings.profile, destinations: chosen } });
  };
  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title="Career" subtitle="For fellowships, new posts and working in another country. It is separate from your record, and you can leave it alone if you don’t need it." />
      <div className="space-y-8">
        <section>
          <h2 className="mb-1 font-bold">Which countries interest you?</h2>
          <p className="mb-3 text-muted">Each gets a page where you note its requirements from official sources. The app never assumes you are eligible.</p>
          <div className="flex flex-wrap gap-2">
            {[...new Set([...DEFAULT_COUNTRIES, ...chosen])].map((c) => {
              const on = chosen.includes(c);
              return <button key={c} type="button" aria-pressed={on} onClick={() => setChosen(on ? chosen.filter((x) => x !== c) : [...chosen, c])} className={cx('h-11 rounded-full border px-4 font-semibold', on ? 'border-accent bg-accent text-accent-ink' : 'border-line bg-surface')}>{c}</button>;
            })}
          </div>
          <form className="mt-3 flex max-w-sm gap-2" onSubmit={(e) => {
            e.preventDefault();
            if (other.trim()) setChosen([...new Set([...chosen, other.trim()])]);
            setOther('');
          }}>
            <Input aria-label="Another country" value={other} onChange={(e) => setOther(e.target.value)} placeholder="Another country" /><Button type="submit" className="shrink-0" icon={<Plus size={17} />}>Add</Button>
          </form>
        </section>
        <section><h2 className="mb-3 font-bold">Do you have a goal in mind?</h2><AimFields aim={aim} onChange={setAim} /></section>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" size="lg" disabled={busy} onClick={() => void start()}>Start</Button>
          <Button variant="ghost" size="lg" onClick={() => void updateSettings({ careerSetup: true })}>Skip this</Button>
        </div>
      </div>
    </div>
  );
}

export function CareerSettings() {
  const { settings, updateSettings, toast } = useApp();
  const [home, setHome] = useState(settings.homeCurrency);
  const [stale, setStale] = useState(settings.staleMonths);
  return (
    <div className="max-w-3xl space-y-8">
      <form className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        void updateSettings({ homeCurrency: home.toUpperCase().slice(0, 3), staleMonths: Math.max(1, Math.min(36, stale || 6)) }).then(() => toast('Saved'));
      }}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Your home currency" htmlFor="pf-cur" help="Three letters, used to compare offers. For example INR."><Input id="pf-cur" value={home} maxLength={3} onChange={(e) => setHome(e.target.value.toUpperCase())} /></Field>
          <Field label="Remind me to re-check requirements after (months)" htmlFor="pf-stale"><Input id="pf-stale" type="number" min={1} max={36} value={stale} onChange={(e) => setStale(Number(e.target.value))} /></Field>
        </div>
        <Button type="submit" variant="primary">Save</Button>
      </form>
      <section><h2 className="mb-3 font-bold">Lists used in Career</h2><ListSettings career /></section>
    </div>
  );
}
