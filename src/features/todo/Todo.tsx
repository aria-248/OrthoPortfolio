import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Bell, CalendarPlus, Check, Plus, Sunrise, Trash2 } from 'lucide-react';
import { useApp } from '@/app/state';
import { db } from '@/db/db';
import { createRecord, deleteRecord, restoreRecord, updateRecord } from '@/db/repo';
import { Tile, useNow } from '@/components/brand';
import { SwipeRow } from '@/components/SwipeRow';
import { Button, ConfirmDialog, DemoBadge, Input, PageHeader, Toggle } from '@/components/ui';
import { recordTitle } from '@/domain/modules';
import type { ProRecord } from '@/domain/types';
import { addDays, cx, formatDate, localISODate, parseLocalDate, str } from '@/lib/util';
import { todosICS } from '@/services/calendar';
import { notificationsSupported, requestNotificationPermission } from '@/services/notifications/reminders';
import { saveFile } from '@/services/platform/host';
import { groupTodos, isOpen, isTodo, otherDates } from '@/services/todo';

export function useTodoActions() {
  const { toast } = useApp();
  return {
    done: (t: ProRecord) => void updateRecord(t.id, { data: { status: 'Done' } }).then(() => toast('Done', { action: { label: 'Undo', run: () => void updateRecord(t.id, { data: { status: 'Open' } }) } })),
    undo: (t: ProRecord) => void updateRecord(t.id, { data: { status: 'Open' } }),
    tomorrow: (t: ProRecord) => {
      const before = t.data.due;
      void updateRecord(t.id, { data: { due: localISODate(addDays(new Date(), 1)) } }).then(() => toast('Moved to tomorrow', { action: { label: 'Undo', run: () => void updateRecord(t.id, { data: { due: before } }) } }));
    },
    remove: (t: ProRecord) => void deleteRecord(t.id).then(() => toast('Moved to Trash', { action: { label: 'Undo', run: () => void restoreRecord(t.id) } })),
  };
}

export function TodoLine({ t, showDate }: { t: ProRecord; showDate?: boolean }) {
  const { openEditor, settings } = useApp();
  const act = useTodoActions();
  const title = str(t.data.title);
  const isDone = t.data.status === 'Done';
  const sub = [showDate && t.data.due ? formatDate(str(t.data.due), settings.dateFormat) : '', str(t.data.time)].filter(Boolean).join(' · ');
  return (
    <div className="flex items-center">
      <button type="button" aria-label={isDone ? `“${title}” is done. Mark it not done` : `Mark “${title}” done`} onClick={() => (isDone ? act.undo(t) : act.done(t))} className="group flex h-12 w-12 shrink-0 items-center justify-center">
        <span className={cx('flex h-6 w-6 items-center justify-center rounded-full border-2', isDone ? 'border-accent bg-accent text-accent-ink' : 'border-muted group-hover:border-accent')}><Check size={14} strokeWidth={3} className={isDone ? '' : 'opacity-0 group-hover:opacity-100'} /></span>
      </button>
      <button type="button" className="min-w-0 flex-1 py-2.5 pr-2 text-left" onClick={() => openEditor({ type: 'task', id: t.id })}>
        <span className={cx('flex items-center gap-2 font-medium leading-snug', isDone && 'text-muted line-through')}>{title}{t.isDemo && <DemoBadge />}</span>
        {sub && <span className="block text-sm text-muted">{sub}</span>}
      </button>
    </div>
  );
}

export default function Todo() {
  const { settings, updateSettings, toast, openRecord, navigate } = useApp();
  const now = useNow();
  const today = localISODate(now);
  const all = useLiveQuery(() => db.records.where('type').anyOf('task', 'plan', 'cpd', 'document').filter((r) => !r.deletedAt).toArray(), []) ?? [];
  const [day, setDay] = useState('');
  const [title, setTitle] = useState('');
  const [when, setWhen] = useState<string>(today);
  const [time, setTime] = useState('');
  const [ask, setAsk] = useState<ProRecord | null>(null);
  const act = useTodoActions();
  const open = useMemo(() => all.filter(isOpen), [all]);
  const done = all.filter((r) => isTodo(r) && r.data.status === 'Done').sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const groups = groupTodos(day ? open.filter((t) => t.data.due === day) : open, now);
  const plans = all.filter((r) => r.type === 'plan' && r.data.status === 'Planned').map((r) => ({ r, date: str(r.data.date), label: 'Theatre list' }));
  const dates = [...plans, ...otherDates(all, now)].filter((d) => (day ? d.date === day : d.date >= today)).sort((a, b) => a.date.localeCompare(b.date));
  const count = (iso: string) => open.filter((t) => t.data.due === iso).length + plans.filter((p) => p.date === iso).length;
  const week = Array.from({ length: 7 }, (_, i) => addDays(now, i));
  const dated = open.filter((t) => str(t.data.due) >= today && !t.isDemo);
  const allowed = notificationsSupported() && Notification.permission === 'granted';
  const pickDay = (iso: string) => {
    setDay(day === iso ? '' : iso);
    setWhen(iso);
  };
  const add = async () => {
    if (!title.trim()) return;
    await createRecord('task', { title: title.trim(), due: when || undefined, time: when && time ? time : undefined });
    setTitle('');
    setTime('');
    toast('Added to your list');
  };
  const chip = (label: string, v: string) => (
    <button type="button" aria-pressed={when === v} onClick={() => setWhen(v)} className={cx('h-11 rounded-full border px-4 text-sm font-semibold', when === v ? 'border-accent bg-accent text-accent-ink' : 'border-line')}>{label}</button>
  );
  const tomorrow = localISODate(addDays(now, 1));
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="To-do list" />
      {/* the week ahead */}
      <div className="mb-4 grid grid-cols-7 gap-1.5" role="group" aria-label="Choose a day">
        {week.map((d, i) => {
          const iso = localISODate(d);
          const n = count(iso);
          return (
            <button key={iso} type="button" aria-pressed={day === iso} aria-label={`${d.toLocaleDateString(undefined, { weekday: 'short' })} ${d.getDate()}${i ? '' : ', today'}, ${n} item${n === 1 ? '' : 's'}`} onClick={() => pickDay(iso)} className={cx('flex flex-col items-center rounded-2xl border pb-2 pt-2.5', day === iso ? 'border-accent bg-accent text-accent-ink' : 'border-line bg-surface')}>
              <span className="text-xs font-medium">{d.toLocaleDateString(undefined, { weekday: 'short' })}</span>{' '}
              <span className={cx('text-lg font-bold leading-tight', !i && day !== iso && 'text-accent')}>{d.getDate()}</span>
              <span className="mt-1 flex h-1.5 gap-0.5">{Array.from({ length: Math.min(3, n) }, (_, k) => <span key={k} className={cx('h-1.5 w-1.5 rounded-full', day === iso ? 'bg-accent-ink' : 'bg-spark')} />)}</span>
            </button>
          );
        })}
      </div>

      <form className="mb-6 rounded-2xl border border-line bg-surface p-3" onSubmit={(e) => (e.preventDefault(), void add())}>
        <label htmlFor="todo-new" className="sr-only">New to-do</label>
        <div className="flex gap-2">
          <Input id="todo-new" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add something to do" enterKeyHint="done" autoComplete="off" />
          <Button type="submit" variant="primary" icon={<Plus size={19} />} disabled={!title.trim()} className="shrink-0">Add</Button>
        </div>
        {title.trim() && (
          <div className="anim-in mt-3 flex flex-wrap items-center gap-2">
            {chip('Today', today)}{chip('Tomorrow', tomorrow)}{chip('Any time', '')}
            <input type="date" aria-label="Another day" value={when} min={today} onChange={(e) => setWhen(e.target.value)} className={cx('h-11 w-[9.5rem] rounded-full border bg-surface px-3', when && when !== today && when !== tomorrow ? 'border-accent' : 'border-line')} />
            {when && <label className="flex items-center gap-2 text-sm font-medium">Remind me at <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="h-11 w-[7.5rem] rounded-full border border-line bg-surface px-3" /></label>}
          </div>
        )}
      </form>

      {!groups.length && !dates.length && <p className="py-6 text-center text-muted">{day ? 'Nothing on this day.' : 'Nothing to do. Add something above, or say “remind me to…” in a note.'}</p>}
      <div className="space-y-5">
        {groups.map((g) => (
          <section key={g.key}>
            <h2 className={cx('mb-1.5 font-bold', g.key === 'today' && 'text-accent')}>{g.label}</h2>
            <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line">
              {g.items.map((t) => (
                <SwipeRow key={t.id} name={str(t.data.title)} actions={[...(str(t.data.due) <= today ? [{ label: 'Tomorrow', icon: <Sunrise size={19} />, run: () => act.tomorrow(t) }] : []), { label: 'Delete', icon: <Trash2 size={19} />, danger: true, run: () => setAsk(t) }]}>
                  <TodoLine t={t} showDate={['earlier', 'week', 'later'].includes(g.key)} />
                </SwipeRow>
              ))}
            </ul>
          </section>
        ))}
        {dates.length > 0 && (
          <section>
            <h2 className="mb-1.5 font-bold">Also coming up</h2>
            <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
              {dates.map((d) => (
                <li key={d.r.id + d.label}><button type="button" onClick={() => openRecord(d.r.id)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-raised">
                  <Tile type={d.r.type} /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{recordTitle(d.r.type, d.r.data)}</span><span className="text-sm text-muted">{d.label} · {d.date === today ? 'Today' : (parseLocalDate(d.date) ?? now).toLocaleDateString(undefined, { weekday: 'short' }) + ' ' + formatDate(d.date, settings.dateFormat)}</span></span>
                </button></li>
              ))}
            </ul>
          </section>
        )}
        {done.length > 0 && !day && (
          <details>
            <summary className="cursor-pointer py-2 font-semibold">Done ({done.length})</summary>
            <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line">{done.slice(0, 50).map((t) => <SwipeRow key={t.id} name={str(t.data.title)} actions={[{ label: 'Delete', icon: <Trash2 size={19} />, danger: true, run: () => setAsk(t) }]}><TodoLine t={t} showDate /></SwipeRow>)}</ul>
          </details>
        )}
      </div>

      <section className="mt-8 space-y-4 rounded-2xl border border-line bg-surface p-4">
        <h2 className="flex items-center gap-2 font-bold"><Bell size={19} className="text-accent" />Reminders</h2>
        {notificationsSupported() && (
          <Toggle
            checked={settings.reminders.todo && allowed}
            onChange={async (on) => {
              if (on && (await requestNotificationPermission()) !== 'granted') return toast('Notifications are blocked for this app in your device’s settings. The calendar below still works.');
              void updateSettings({ reminders: { ...settings.reminders, todo: on } });
            }}
            label="Notify me about today’s list"
            description={<>Each morning at {settings.reminders.todoTime}, and at any time you set on an item. It works while the app is open or still in the background. <button type="button" className="font-medium text-accent underline underline-offset-2" onClick={() => navigate('settings-reminders')}>Change the time</button></>}
          />
        )}
        <div>
          <p className="mb-2">{notificationsSupported() ? 'For an alert even when the app is closed, add' : 'To be reminded, add'} your list to the phone’s calendar.</p>
          <Button icon={<CalendarPlus size={18} />} disabled={!dated.length} onClick={() => void saveFile('To-do list.ics', todosICS(dated.map((t) => ({ id: t.id, date: str(t.data.due), time: str(t.data.time), title: str(t.data.title), note: str(t.data.notes) }))), 'text/calendar').then(() => toast('Open the file to add them to your calendar'), (e: Error) => toast(e.message))}>{dated.length ? `Add ${dated.length} to my calendar` : 'Nothing dated yet'}</Button>
        </div>
      </section>

      <ConfirmDialog open={!!ask} title="Delete this to-do?" body={ask ? `“${str(ask.data.title)}” goes to Trash.` : ''} confirmLabel="Delete" danger onCancel={() => setAsk(null)} onConfirm={() => {
        if (ask) act.remove(ask);
        setAsk(null);
      }} />
    </div>
  );
}
