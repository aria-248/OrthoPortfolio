import { useMemo, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, ChevronRight, History, Image, Inbox, Mic, NotebookPen, Plus, SlidersHorizontal, X } from 'lucide-react';
import { useApp } from '@/app/state';
import { db } from '@/db/db';
import { updateRecord } from '@/db/repo';
import { Tile, hue, iconOf, useNow } from '@/components/brand';
import { SKIES, partOfDay } from '@/components/scenery/paint';
import { resolveScene, Scenery } from '@/components/scenery/Scenery';
import { Button, Notice } from '@/components/ui';
import { InstallCard } from '@/components/InstallCard';
import { MODULES, recordTitle } from '@/domain/modules';
import { displayName, type HomeBlock } from '@/domain/settings';
import type { ProRecord, RecordType } from '@/domain/types';
import { addDays, cx, daysBetween, formatDate, greeting, localISODate, normalise, parseLocalDate, str } from '@/lib/util';
import { againFrom, caseFromPlan, lookBack, usuals } from '@/services/journey';
import { dailyCheckinDue, weeklyReview, weeklyReviewDue } from '@/services/notifications/reminders';
import { groupTodos, otherDates } from '@/services/todo';
import { TodoLine } from '@/features/todo/Todo';

export const QUICK_LABEL: Partial<Record<RecordType, string>> = { case: 'Operation', plan: 'Plan a list', research: 'Research', cpd: 'Course or CPD', audit: 'Audit', teaching: 'Teaching', achievement: 'Achievement', task: 'To-do', clinical: 'Clinic', technique: 'Playbook page', document: 'Certificate' };

function dayWord(iso: string, now: Date): string {
  const d = parseLocalDate(iso);
  if (!d) return '';
  const n = daysBetween(now, d);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  if (n > 1 && n < 7) return d.toLocaleDateString(undefined, { weekday: 'long' });
  return '';
}

export function Today() {
  const { settings, openCapture, openEditor, navigate, updateSettings } = useApp();
  const all = useLiveQuery(() => db.records.filter((r) => !r.deletedAt).toArray(), []);
  const records = useMemo(() => all ?? [], [all]);
  const now = useNow();
  const today = localISODate(now);
  const name = displayName(settings.profile);
  const st = settings.reminderState;
  const scene = resolveScene(settings.scene, now);
  const waiting = useLiveQuery(() => db.notes.filter((n) => ['unprocessed', 'transcribed', 'awaiting_review', 'partially_converted'].includes(n.status)).count(), []) ?? 0;
  const sky = SKIES[partOfDay(now)];
  const checkin = dailyCheckinDue(settings.reminders, st, now);
  const cases = useMemo(() => records.filter((r) => r.type === 'case'), [records]);
  const usual = useMemo(() => usuals(cases, now, 3), [cases, today]); // eslint-disable-line react-hooks/exhaustive-deps

  const add = (t: RecordType) => {
    const k = MODULES[t].dateKey;
    openEditor({ type: t, quick: true, defaults: { ...(k && t !== 'document' && t !== 'task' ? { [k]: t === 'plan' ? localISODate(addDays(now, 1)) : today } : {}), ...((t === 'case' || t === 'plan') && settings.profile.institution ? { institution: settings.profile.institution } : {}) } });
  };

  const blocks: Record<HomeBlock, ReactNode> = {
    plan: <PlanBlock key="plan" records={records} now={now} />,
    next: <NextBlock key="next" records={records} now={now} />,
    lookback: <LookBackBlock key="lookback" records={records} now={now} />,
    week: <WeekBlock key="week" records={records} now={now} />,
  };

  return (
    <div>
      {/* The view: reaches the screen edges on a phone, and leaves the landscape clear */}
      <section className={cx('relative -mx-4 overflow-hidden rounded-b-[1.75rem] md:mx-0 md:rounded-[1.75rem]', !scene && 'bg-accent text-accent-ink')} style={scene ? { background: sky.upper, color: sky.ink } : undefined}>
        {scene && <Scenery scene={scene} now={now} className="absolute inset-0" />}
        <div className={cx('relative flex flex-col px-5 pb-4 pt-4 md:px-7 md:pb-6 md:pt-6', scene ? 'h-[clamp(16rem,40svh,23rem)] md:h-[25rem]' : 'gap-6')}>
          <p className="text-sm font-medium">{now.toLocaleDateString(undefined, { weekday: 'long' })}, {formatDate(today, settings.dateFormat)}</p>
          <h1 className="text-2xl font-bold leading-tight tracking-tight md:text-3xl">{greeting(now)}{name ? `, ${name}` : ''}</h1>
          <button type="button" onClick={() => openCapture()} className="mt-auto flex h-14 items-center gap-3 self-center rounded-full bg-surface pl-1.5 pr-6 text-ink shadow-lg transition active:scale-[.98] md:self-start">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-accent text-accent-ink"><Mic size={23} strokeWidth={2.2} /></span>
            <span className="font-semibold">{checkin ? 'How was today? Tell me' : 'Tap and say what you did'}</span>
          </button>
        </div>
      </section>

      {checkin && (
        <div className="mt-2 flex justify-center gap-1">
          <Button size="sm" variant="ghost" onClick={() => void updateSettings({ reminderState: { ...st, snoozedUntil: new Date(Date.now() + 3600_000).toISOString() } })}>Ask me in an hour</Button>
          <Button size="sm" variant="ghost" onClick={() => void updateSettings({ reminderState: { ...st, skippedOn: today } })}>Nothing today</Button>
        </div>
      )}

      {/* Quick actions: six fit one row on a laptop, two rows on a phone */}
      <div className="mt-3 grid grid-cols-3 gap-2 md:mt-5 md:grid-cols-6">
        {settings.quickActions.map((t) => {
          const Icon = iconOf(t);
          return (
            <button key={t} type="button" onClick={() => add(t)} style={hue(t)} className="flex flex-col items-center gap-1.5 rounded-2xl border border-line bg-surface px-1 py-2.5 text-sm font-semibold transition active:scale-[.97] hover:border-hue">
              <span className="tile h-10 w-10 rounded-[0.8rem]"><Icon size={21} strokeWidth={2} /></span>
              {QUICK_LABEL[t] ?? MODULES[t].label}
            </button>
          );
        })}
      </div>

      {waiting > 0 && (
        <button type="button" onClick={() => navigate('inbox')} className="mt-3 flex w-full items-center gap-3 rounded-2xl bg-raised px-4 py-3 text-left">
          <Inbox size={20} className="text-accent" />
          <span className="flex-1 font-medium">{waiting} note{waiting === 1 ? '' : 's'} waiting in your Inbox</span>
          <ChevronRight size={18} className="text-muted" />
        </button>
      )}

      {usual.length > 0 && (
        <div className="mt-4">
          <p className="mb-2 text-sm font-semibold text-muted">Log a usual operation again</p>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 scrollbar-none md:mx-0 md:flex-wrap md:px-0">
            {usual.map((u) => (
              <button key={u.key} type="button" onClick={() => openEditor({ type: 'case', quick: true, defaults: { ...againFrom(u.from), date: today } })} style={hue('case')} className="flex shrink-0 items-center gap-2 rounded-full border border-line bg-surface py-2 pl-3 pr-4 text-left hover:border-hue">
                <Plus size={17} className="text-hue" />
                <span><span className="block font-semibold leading-tight">{u.procedure}</span>{u.role && <span className="block max-w-[14rem] truncate text-xs text-muted">{u.role}</span>}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-4"><InstallCard /></div>
      {records.some((r) => r.isDemo) && (
        <Notice tone="warn" className="mt-4">
          These are demo entries, not real records. <button type="button" className="font-semibold underline" onClick={() => navigate('settings-data')}>Remove them</button>
        </Notice>
      )}

      <div className="mt-4 grid items-start gap-3 md:grid-cols-2 md:gap-4">{settings.homeBlocks.map((b) => blocks[b])}</div>
      <div className="mt-4 flex justify-center gap-1">
        <Button variant="ghost" size="sm" icon={<Image size={16} />} onClick={() => navigate('settings-look')}>Change the view</Button>
        <Button variant="ghost" size="sm" icon={<SlidersHorizontal size={16} />} onClick={() => navigate('settings-home')}>Arrange</Button>
      </div>
    </div>
  );
}

function Card({ title, action, children, className }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx('rounded-2xl border border-line bg-surface p-4', className)}>
      <div className="mb-2 flex min-h-9 items-center justify-between gap-2"><h2 className="font-bold">{title}</h2>{action}</div>
      {children}
    </section>
  );
}

/* ---------------- theatre list ---------------- */

function PlanBlock({ records, now }: { records: ProRecord[]; now: Date }) {
  const { openEditor, openRecord, toast, navigate, settings } = useApp();
  const today = localISODate(now);
  const plans = records.filter((r) => r.type === 'plan' && r.data.status === 'Planned').sort((a, b) => str(a.data.date).localeCompare(str(b.data.date)));
  const due = plans.filter((p) => str(p.data.date) <= today);
  const next = plans.filter((p) => str(p.data.date) > today).slice(0, 3);
  const pages = new Map(records.filter((r) => r.type === 'technique').map((r) => [normalise(str(r.data.procedure)), r]));
  if (!plans.length) return null;
  const set = async (p: ProRecord, status: string) => {
    await updateRecord(p.id, { data: { status } });
    toast(status === 'Postponed' ? 'Marked as postponed' : 'Marked as cancelled', { action: { label: 'Undo', run: () => void updateRecord(p.id, { data: { status: 'Planned' } }) } });
  };
  const Page = ({ p }: { p: ProRecord }) => {
    const t = pages.get(normalise(str(p.data.procedure)));
    return t ? <Button size="sm" icon={<NotebookPen size={16} />} onClick={() => openRecord(t.id)}>My notes</Button> : null;
  };
  return (
    <Card title={due.length ? 'Did these go ahead?' : 'Coming up in theatre'} action={<Button size="sm" variant="ghost" onClick={() => navigate('cases-plan')}>All</Button>}>
      <ul className="space-y-3">
        {due.slice(0, 4).map((p) => (
          <li key={p.id} className="rounded-2xl bg-raised p-3">
            <div className="flex items-center gap-3">
              <Tile type="plan" />
              <button type="button" className="min-w-0 flex-1 text-left" onClick={() => openRecord(p.id)}>
                <span className="block truncate font-semibold">{str(p.data.procedure)}</span>
                <span className="block truncate text-sm text-muted">{[dayWord(str(p.data.date), now) || formatDate(str(p.data.date), settings.dateFormat), str(p.data.diagnosis)].filter(Boolean).join(' · ')}</span>
              </button>
              <button type="button" aria-label={`${str(p.data.procedure)} did not happen`} className="flex h-11 w-11 items-center justify-center rounded-xl text-muted hover:bg-surface" onClick={() => void set(p, 'Cancelled')}><X size={19} /></button>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" variant="primary" icon={<Check size={17} />} onClick={() => openEditor({ type: 'case', quick: true, defaults: caseFromPlan(p), onSaved: () => void updateRecord(p.id, { data: { status: 'Done' } }) })}>Add to my log</Button>
              <Button size="sm" onClick={() => void set(p, 'Postponed')}>Postponed</Button>
              <Page p={p} />
            </div>
          </li>
        ))}
        {next.map((p) => (
          <li key={p.id} className="flex items-center gap-3">
            <Tile type="plan" />
            <button type="button" className="min-w-0 flex-1 py-1 text-left" onClick={() => openRecord(p.id)}>
              <span className="block truncate font-semibold">{str(p.data.procedure)}</span>
              <span className="block truncate text-sm text-muted">{[dayWord(str(p.data.date), now) || formatDate(str(p.data.date), settings.dateFormat), str(p.data.supervisor)].filter(Boolean).join(' · ')}</span>
            </button>
            <Page p={p} />
          </li>
        ))}
      </ul>
    </Card>
  );
}

/* ---------------- to-do ---------------- */

function NextBlock({ records, now }: { records: ProRecord[]; now: Date }) {
  const { openEditor, openRecord, settings, navigate } = useApp();
  const items = groupTodos(records, now).filter((g) => g.key !== 'later').flatMap((g) => g.items.map((t) => ({ t, label: g.label })));
  const dates = otherDates(records, now, 7).slice(0, 2);
  const shown = items.slice(0, 5);
  return (
    <Card title="To-do" action={<span className="flex"><Button size="sm" variant="ghost" icon={<Plus size={17} />} onClick={() => openEditor({ type: 'task', quick: true, defaults: { due: localISODate(now) } })}>Add</Button><Button size="sm" variant="ghost" onClick={() => navigate('todo')}>All</Button></span>}>
      {!shown.length && !dates.length && <p className="pb-1 text-muted">Nothing to do right now.</p>}
      <ul className="-ml-3">
        {shown.map(({ t, label }, i) => (
          <li key={t.id}>
            {label !== shown[i - 1]?.label && <p className="ml-3 mt-1 text-xs font-semibold text-muted">{label}</p>}
            <TodoLine t={t} showDate={label === 'From earlier' || label === 'In the next week'} />
          </li>
        ))}
      </ul>
      {items.length > shown.length && <Button size="sm" variant="ghost" onClick={() => navigate('todo')}>{items.length - shown.length} more</Button>}
      {dates.length > 0 && (
        <ul className="mt-1 border-t border-line pt-1">
          {dates.map((u) => (
            <li key={u.r.id + u.label}>
              <button type="button" className="flex w-full items-center gap-3 rounded-xl py-1.5 text-left hover:bg-raised" onClick={() => openRecord(u.r.id)}>
                <Tile type={u.r.type} size="sm" />
                <span className="min-w-0 flex-1"><span className="block truncate font-medium">{recordTitle(u.r.type, u.r.data)}</span><span className="text-sm text-muted">{u.label} · {dayWord(u.date, now) || formatDate(u.date, settings.dateFormat)}</span></span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/* ---------------- looking back ---------------- */

function LookBackBlock({ records, now }: { records: ProRecord[]; now: Date }) {
  const { openRecord } = useApp();
  const m = useMemo(() => lookBack(records, now), [records, localISODate(now)]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!m) return null;
  return (
    <button type="button" onClick={() => openRecord(m.recordId)} className="flex w-full items-start gap-4 rounded-2xl bg-raised p-4 text-left">
      <History size={24} className="mt-0.5 shrink-0 text-accent" />
      <span className="min-w-0"><span className="block font-bold leading-snug">{m.title}</span>{m.detail && <span className="mt-1 block text-muted">{m.detail}</span>}</span>
    </button>
  );
}

/* ---------------- this week ---------------- */

function WeekBlock({ records, now }: { records: ProRecord[]; now: Date }) {
  const { openRecord, navigate, settings, updateSettings } = useApp();
  const today = localISODate(now);
  const start = localISODate(addDays(now, -6));
  const st = settings.reminderState;
  const week = weeklyReviewDue(settings.reminders, st, now) ? weeklyReview(records, now) : null;
  const counts = (['case', 'clinical', 'cpd', 'teaching', 'audit', 'achievement'] as RecordType[]).map((t) => [t, records.filter((r) => r.type === t && str(r.data[MODULES[t].dateKey!]) >= start && str(r.data[MODULES[t].dateKey!]) <= today).length] as const).filter(([, n]) => n > 0);
  const review = week && (week.staleResearch.length || week.pendingVerification || week.daysWithoutEntries.length) ? week : null;
  return (
    <Card title="This week" action={!settings.reminders.enabled ? <Button size="sm" variant="ghost" onClick={() => navigate('settings-reminders')}>Remind me</Button> : undefined}>
      {counts.length ? (
        <ul className="flex flex-wrap gap-x-5 gap-y-2">
          {counts.map(([t, n]) => <li key={t} className="flex items-center gap-2"><Tile type={t} size="sm" /><span>{QUICK_LABEL[t]}: <b className="tabular-nums">{n}</b></span></li>)}
        </ul>
      ) : <p className="text-muted">Nothing recorded in the last seven days.</p>}
      {review && (
        <div className="mt-4 border-t border-line pt-3">
          <div className="flex items-center justify-between"><p className="font-semibold">Worth a look</p><Button size="sm" variant="ghost" onClick={() => void updateSettings({ reminderState: { ...st, weeklyDismissedOn: today } })}>Dismiss</Button></div>
          <ul className="space-y-1.5">
            {review.daysWithoutEntries.length > 0 && <li>Nothing for {review.daysWithoutEntries.map((d) => (parseLocalDate(d) ?? now).toLocaleDateString(undefined, { weekday: 'short' })).join(', ')}. Anything to add?</li>}
            {review.pendingVerification > 0 && <li><button type="button" className="text-left font-medium text-accent underline underline-offset-2" onClick={() => navigate('cases-signoff')}>{review.pendingVerification} operations not signed off yet</button></li>}
            {review.staleResearch.slice(0, 2).map((r) => <li key={r.id}><button type="button" className="text-left font-medium text-accent underline underline-offset-2" onClick={() => openRecord(r.id)}>{recordTitle('research', r.data)}</button>: no update for a month</li>)}
          </ul>
        </div>
      )}
    </Card>
  );
}
