import { useState } from 'react';
import { Pencil } from 'lucide-react';
import { useApp } from '@/app/state';
import { useNow } from '@/components/brand';
import { Button, Field, Input } from '@/components/ui';
import type { Aim } from '@/domain/settings';
import { daysBetween, formatDate, parseLocalDate } from '@/lib/util';

export function AimFields({ aim, onChange }: { aim: Aim; onChange: (a: Aim) => void }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="What are you working towards?" htmlFor="aim-t"><Input id="aim-t" value={aim.text} maxLength={90} onChange={(e) => onChange({ ...aim, text: e.target.value })} placeholder="e.g. Arthroplasty fellowship" /></Field>
      <Field label="Date, if there is one" htmlFor="aim-d"><Input id="aim-d" type="date" value={aim.date} onChange={(e) => onChange({ ...aim, date: e.target.value })} /></Field>
    </div>
  );
}

/** The goal and how long is left. Nothing shows until one is written. */
export function AimCard() {
  const { settings, updateSettings } = useApp();
  const now = useNow();
  const [edit, setEdit] = useState<Aim | null>(null);
  const { text, date } = settings.aim;
  const d = parseLocalDate(date);
  const days = d ? daysBetween(now, d) : null;
  if (edit)
    return (
      <form className="mb-5 space-y-4 rounded-2xl border border-line bg-surface p-4" onSubmit={(e) => (e.preventDefault(), void updateSettings({ aim: edit }).then(() => setEdit(null)))}>
        <AimFields aim={edit} onChange={setEdit} />
        <div className="flex gap-2"><Button type="submit" variant="primary">Save</Button><Button variant="ghost" onClick={() => setEdit(null)}>Cancel</Button></div>
      </form>
    );
  if (!text) return <Button className="mb-5" icon={<Pencil size={16} />} onClick={() => setEdit(settings.aim)}>Write down your goal</Button>;
  return (
    <section className="mb-5 flex items-center gap-4 rounded-2xl bg-raised p-4">
      {days !== null && days >= 0 && <span className="shrink-0 text-center"><span className="block text-3xl font-bold leading-none tabular-nums text-accent">{days}</span><span className="text-xs font-medium text-muted">{days === 1 ? 'day' : 'days'}</span></span>}
      <span className="min-w-0 flex-1"><span className="block text-sm text-muted">Working towards</span><span className="block font-bold leading-snug">{text}</span>{d && days !== null && days < 0 && <span className="text-sm text-muted">{formatDate(date, settings.dateFormat)} has passed</span>}</span>
      <Button variant="ghost" size="sm" aria-label="Change your goal" icon={<Pencil size={16} />} onClick={() => setEdit(settings.aim)} />
    </section>
  );
}
