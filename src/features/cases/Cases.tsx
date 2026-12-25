import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CalendarPlus, Download, FileText, Filter, NotebookPen, PenLine, Plus, Search, ShieldCheck, X } from 'lucide-react';
import { useApp } from '@/app/state';
import { db } from '@/db/db';
import { logHistory, updateRecord } from '@/db/repo';
import { Tile } from '@/components/brand';
import { useFieldDefs, PrivacyReminder } from '@/components/RecordEditor';
import { Bar, NeedsInfo, RecordList } from '@/components/RecordList';
import { Button, ConfirmDialog, Empty, Input, PageHeader, Select, Spinner, Tabs } from '@/components/ui';
import { VERIFICATION } from '@/domain/modules';
import type { ProRecord } from '@/domain/types';
import { addDays, cx, formatDate, localISODate, normalise, str } from '@/lib/util';
import { recordsToCSV } from '@/services/export/csv';
import { toPDF } from '@/services/export/doc';
import { buildReport, buildSignOff } from '@/services/export/report';
import { countByRegion, progressByProcedure, ROLE_STEPS } from '@/services/journey';
import { saveFile } from '@/services/platform/host';
import { caseSummary } from '@/services/stats';
import { BodyMap, FILL, shade } from './BodyMap';

const FILTERS = [
  ['procedure', 'Procedure'],
  ['region', 'Part of the body'],
  ['subspecialty', 'Subspecialty'],
  ['role', 'Role'],
  ['institution', 'Hospital'],
  ['supervisor', 'Consultant'],
  ['verification', 'Verification'],
] as const;

type View = 'list' | 'plan' | 'insights' | 'playbook' | 'signoff';

export default function Cases({ tab }: { tab?: string }) {
  const { openEditor, settings, navigate } = useApp();
  const all = useLiveQuery(() => db.records.where('type').anyOf('case', 'plan', 'technique').filter((r) => !r.deletedAt).toArray(), []);
  const cases = useMemo(() => (all ?? []).filter((r) => r.type === 'case').sort((a, b) => str(b.data.date).localeCompare(str(a.data.date)) || b.createdAt.localeCompare(a.createdAt)), [all]);
  const plans = useMemo(() => (all ?? []).filter((r) => r.type === 'plan').sort((a, b) => str(a.data.date).localeCompare(str(b.data.date))), [all]);
  const pages = useMemo(() => (all ?? []).filter((r) => r.type === 'technique').sort((a, b) => str(a.data.procedure).localeCompare(str(b.data.procedure))), [all]);
  const view: View = (['plan', 'insights', 'playbook', 'signoff'] as const).find((v) => v === tab) ?? 'list';
  const inst: Record<string, string> = settings.profile.institution ? { institution: settings.profile.institution } : {};
  const add =
    view === 'plan'
      ? { label: 'Plan an operation', run: () => openEditor({ type: 'plan', quick: true, defaults: { date: localISODate(addDays(new Date(), 1)), ...inst } }) }
      : view === 'playbook'
        ? { label: 'New page', run: () => openEditor({ type: 'technique', quick: false }) }
        : { label: 'Add case', run: () => openEditor({ type: 'case', quick: true, defaults: { date: localISODate(), ...inst } }) };
  const year = String(new Date().getFullYear());
  const thisYear = cases.filter((c) => str(c.data.date).startsWith(year)).length;
  return (
    <div>
      <PageHeader title="Case Log" subtitle={cases.length ? `${cases.length} operation${cases.length === 1 ? '' : 's'}, ${thisYear} this year` : 'Your surgical logbook'} actions={<Button variant="primary" icon={<Plus size={19} />} onClick={add.run}>{add.label}</Button>} />
      <Tabs label="Case Log" value={view} onChange={(v) => navigate(v === 'list' ? 'cases' : `cases-${v}`)} tabs={[
        { value: 'list', label: 'Operations' },
        { value: 'plan', label: 'Theatre list', count: plans.filter((p) => p.data.status === 'Planned').length || undefined },
        { value: 'insights', label: 'Insights' },
        { value: 'playbook', label: 'Playbook', count: pages.length || undefined },
        { value: 'signoff', label: 'Sign-off and export' },
      ]} />
      {!all ? <div className="py-20 text-center"><Spinner /></div> : view === 'list' ? <List cases={cases} onAdd={add.run} /> : view === 'plan' ? <Plans plans={plans} onAdd={add.run} /> : view === 'insights' ? <Insights cases={cases} /> : view === 'playbook' ? <Playbook pages={pages} cases={cases} /> : <SignOff cases={cases} />}
    </div>
  );
}

/* ---------------- operations ---------------- */

function List({ cases, onAdd }: { cases: ProRecord[]; onAdd: () => void }) {
  const { caseFilter, setCaseFilter } = useApp();
  const [q, setQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [f, setF] = useState<Record<string, string>>(caseFilter);
  const [open, setOpen] = useState(false);
  useEffect(() => setCaseFilter({}), []); // eslint-disable-line react-hooks/exhaustive-deps
  const options = useMemo(() => Object.fromEntries(FILTERS.map(([k]) => [k, [...new Set([...cases.map((c) => str(c.data[k]).trim()).filter(Boolean), ...(k === 'verification' ? VERIFICATION : [])])].sort()])), [cases]);
  const shown = useMemo(() => {
    const words = normalise(q).split(' ').filter(Boolean);
    return cases.filter((c) => {
      const d = str(c.data.date);
      if ((from && d < from) || (to && d > to)) return false;
      if (FILTERS.some(([k]) => f[k] && (str(c.data[k]).trim() || (k === 'verification' ? 'Self-recorded' : '')) !== f[k])) return false;
      if (!words.length) return true;
      const hay = normalise(Object.values(c.data).filter((v) => typeof v === 'string').join(' '));
      return words.every((w) => hay.includes(w));
    });
  }, [cases, q, from, to, f]);
  const active = [...FILTERS.filter(([k]) => f[k]).map(([k]) => [k, f[k]]), ...(from ? [['from', `From ${from}`]] : []), ...(to ? [['to', `To ${to}`]] : [])];
  const clear = (k: string) => (k === 'from' ? setFrom('') : k === 'to' ? setTo('') : setF((x) => ({ ...x, [k]: '' })));
  if (!cases.length) return <Empty title="No operations yet" action={<Button variant="primary" onClick={onAdd}>Add your first case</Button>}>Tap the microphone and say what you did, or add one by hand.</Empty>;
  return (
    <>
      <div className="mb-3 flex gap-2">
        <div className="relative flex-1">
          <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
          <Input aria-label="Search cases" type="search" enterKeyHint="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Procedure, diagnosis, consultant…" className="pl-10" />
        </div>
        <Button aria-expanded={open} onClick={() => setOpen((s) => !s)} icon={<Filter size={18} />}>Filter</Button>
      </div>
      {active.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {active.map(([k, v]) => <button key={k} type="button" onClick={() => clear(k)} className="inline-flex h-10 items-center gap-1.5 rounded-full bg-accent px-3.5 text-sm font-semibold text-accent-ink">{v}<X size={15} aria-label="remove" /></button>)}
          <span className="text-sm text-muted">{shown.length} of {cases.length}</span>
        </div>
      )}
      {open && (
        <div className="anim-in mb-5 grid grid-cols-2 gap-3 rounded-3xl border border-line bg-surface p-4 lg:grid-cols-4">
          <label className="space-y-1 text-sm"><span className="text-muted">From</span><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="space-y-1 text-sm"><span className="text-muted">To</span><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
          {FILTERS.map(([k, label]) => (
            <label key={k} className="space-y-1 text-sm"><span className="text-muted">{label}</span>
              <Select value={f[k] ?? ''} onChange={(e) => setF((x) => ({ ...x, [k]: e.target.value }))}><option value="">All</option>{options[k].map((o) => <option key={o}>{o}</option>)}</Select>
            </label>
          ))}
        </div>
      )}
      <RecordList records={shown} groupByMonth dateKey="date" renderExtra={(r) => <NeedsInfo r={r} />} renderRight={(r) => (r.data.verification && r.data.verification !== 'Self-recorded' ? <span title={str(r.data.verification)} className="text-ok"><ShieldCheck size={19} aria-label={str(r.data.verification)} /></span> : null)} empty={<Empty title="No operations match">Remove a filter or change the search.</Empty>} />
      <div className="mt-6"><PrivacyReminder /></div>
    </>
  );
}

/* ---------------- theatre list ---------------- */

function Plans({ plans, onAdd }: { plans: ProRecord[]; onAdd: () => void }) {
  const today = localISODate();
  const open = plans.filter((p) => p.data.status === 'Planned' || p.data.status === 'Postponed');
  const past = plans.filter((p) => !open.includes(p)).reverse();
  if (!plans.length) return <Empty title="Nothing planned" action={<Button variant="primary" icon={<CalendarPlus size={18} />} onClick={onAdd}>Plan an operation</Button>}>Add tomorrow’s list, or say “tomorrow I’m assisting in a TKR with Dr Rao”. Afterwards one tap turns each into a logbook entry.</Empty>;
  return (
    <div className="space-y-8">
      <RecordList records={open} renderExtra={(r) => (r.data.status === 'Postponed' ? <span className="text-sm font-medium text-warn">Postponed</span> : str(r.data.date) < today ? <span className="text-sm font-medium text-warn">Did it happen?</span> : null)} empty={<p className="text-muted">Nothing coming up.</p>} />
      {past.length > 0 && <details><summary className="cursor-pointer py-2 font-semibold">Done and cancelled ({past.length})</summary><RecordList records={past} renderExtra={(r) => <span className="text-sm text-muted">{str(r.data.status)}</span>} /></details>}
    </div>
  );
}

/* ---------------- insights ---------------- */

const STEP_FILL = [18, 42, 70, 100].map((p) => `color-mix(in srgb, rgb(var(--accent)) ${p}%, rgb(var(--surface)))`);

function Insights({ cases }: { cases: ProRecord[] }) {
  const { navigate, setCaseFilter } = useApp();
  const [n, setN] = useState(8);
  const [period, setPeriod] = useState('all');
  const rows = useMemo(() => {
    const y = new Date().getFullYear();
    return period === 'all' ? cases : cases.filter((c) => str(c.data.date).startsWith(period === 'year' ? String(y) : String(y - 1)));
  }, [cases, period]);
  const regions = useMemo(() => countByRegion(rows), [rows]);
  const ranked = Object.entries(regions).sort((a, b) => b[1] - a[1]);
  const progress = useMemo(() => progressByProcedure(rows), [rows]);
  const sum = useMemo(() => caseSummary(rows), [rows]);
  const max = Math.max(1, ...ranked.map(([, v]) => v));
  const most = Math.max(1, ...progress.map((p) => p.total));
  const show = (f: Record<string, string>) => {
    setCaseFilter(f);
    navigate('cases');
  };
  if (!cases.length) return <Empty title="Your record in pictures">Once you add operations, this shows where on the body you work, and how your role in each procedure has grown.</Empty>;
  return (
    <div className="space-y-10">
      <Select aria-label="Period" value={period} onChange={(e) => setPeriod(e.target.value)} className="!w-auto"><option value="all">All time</option><option value="year">This year</option><option value="last">Last year</option></Select>
      <section className="rounded-3xl border border-line bg-surface p-5">
        <h2 className="text-xl font-bold">Where you operate</h2>
        <p className="mb-4 text-muted">Tap a part to see its operations.</p>
        <div className="grid items-center gap-6 md:grid-cols-2">
          <BodyMap counts={regions} onPick={(region) => show({ region })} />
          <div>
            <ul className="space-y-1">
              {ranked.map(([name, v]) => (
                <li key={name}><button type="button" onClick={() => show({ region: name })} className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-raised">
                  <span className="h-5 w-5 rounded-md border border-[rgb(var(--h-case))]" style={{ background: FILL[shade(v, max)] }} aria-hidden /><span className="flex-1 font-medium">{name}</span><span className="tabular-nums">{v}</span>
                </button></li>
              ))}
            </ul>
            {rows.length > ranked.reduce((a, [, v]) => a + v, 0) && <p className="mt-2 px-2 text-sm text-muted">{rows.length - ranked.reduce((a, [, v]) => a + v, 0)} without a body part recorded</p>}
          </div>
        </div>
      </section>

      <section className="rounded-3xl border border-line bg-surface p-5">
        <h2 className="text-xl font-bold">Your role in each procedure</h2>
        <ul className="mb-5 mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">{ROLE_STEPS.map((s, i) => <li key={s} className="flex items-center gap-2"><span className="h-4 w-4 rounded border border-accent" style={{ background: STEP_FILL[i] }} aria-hidden />{s}</li>)}</ul>
        <ul className="space-y-4">
          {progress.slice(0, n).map((p) => (
            <li key={p.procedure}>
              <button type="button" onClick={() => show({ procedure: p.procedure })} className="block w-full text-left">
                <span className="flex items-baseline justify-between gap-3"><span className="font-semibold">{p.procedure}</span><span className="tabular-nums">{p.total}</span></span>
                <span className="mt-1.5 flex h-5 gap-0.5" style={{ width: `${Math.max(8, (p.total / most) * 100)}%` }} aria-hidden>
                  {p.counts.map((c, i) => c > 0 && <span key={i} title={`${ROLE_STEPS[i]}: ${c}`} className="border border-accent first:rounded-l last:rounded-r" style={{ flexGrow: c, background: STEP_FILL[i] }} />)}
                  {p.noRole > 0 && <span title={`No role recorded: ${p.noRole}`} className="border border-dashed border-muted first:rounded-l last:rounded-r" style={{ flexGrow: p.noRole }} />}
                </span>
                <span className="mt-1 block text-sm text-muted">{[...p.counts.map((c, i) => (c ? `${c} ${ROLE_STEPS[i].toLowerCase()}` : '')), p.noRole ? `${p.noRole} with no role recorded` : ''].filter(Boolean).join(' · ')}</span>
              </button>
            </li>
          ))}
        </ul>
        {progress.length > n && <Button className="mt-5" onClick={() => setN(999)}>Show all {progress.length}</Button>}
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        {([['By subspecialty', sum.subspecialties], ['By hospital', sum.institutions]] as const).map(([title, list]) => (
          <section key={title} className="space-y-3 rounded-3xl border border-line bg-surface p-5"><h2 className="text-xl font-bold">{title}</h2>{list.slice(0, 8).map((s) => <Bar key={s.label} label={s.label} value={s.count} max={list[0].count} tone={/^(Unclassified|Not recorded)$/.test(s.label) ? 'muted' : 'accent'} />)}</section>
        ))}
      </div>
    </div>
  );
}

/* ---------------- playbook ---------------- */

function Playbook({ pages, cases }: { pages: ProRecord[]; cases: ProRecord[] }) {
  const { openEditor, openRecord } = useApp();
  const [q, setQ] = useState('');
  const have = new Set(pages.map((p) => normalise(str(p.data.procedure))));
  const ideas = progressByProcedure(cases).filter((p) => !have.has(normalise(p.procedure))).slice(0, 5);
  const shown = pages.filter((p) => normalise(Object.values(p.data).join(' ')).includes(normalise(q)));
  return (
    <div className="space-y-6">
      <p className="max-w-prose text-muted">Your own technique notes, one page per procedure: position, steps, kit and what to watch for. When an operation is on your theatre list, its page is one tap away. These are your notes, not clinical guidance.</p>
      {pages.length > 4 && <Input type="search" aria-label="Search playbook" placeholder="Search your pages" value={q} onChange={(e) => setQ(e.target.value)} />}
      {shown.length > 0 && (
        <ul className="grid gap-3 sm:grid-cols-2">
          {shown.map((p) => (
            <li key={p.id}><button type="button" onClick={() => openRecord(p.id)} className="flex h-full w-full items-start gap-4 rounded-3xl border border-line bg-surface p-5 text-left hover:border-[rgb(var(--h-technique))]">
              <Tile type="technique" size="lg" />
              <span><span className="block text-lg font-bold leading-snug">{str(p.data.procedure)}</span><span className="line-clamp-2 text-muted">{str(p.data.approach) || str(p.data.steps).split('\n')[0]}</span></span>
            </button></li>
          ))}
        </ul>
      )}
      {ideas.length > 0 && <section><h2 className="mb-2 font-bold">{pages.length ? 'You also do these often' : 'Start with one you do often'}</h2><div className="flex flex-wrap gap-2">{ideas.map((p) => <Button key={p.procedure} icon={<NotebookPen size={17} />} onClick={() => openEditor({ type: 'technique', quick: false, defaults: { procedure: p.procedure } })}>{p.procedure}</Button>)}</div></section>}
      {!pages.length && !ideas.length && <Empty title="No pages yet" action={<Button variant="primary" onClick={() => openEditor({ type: 'technique', quick: false })}>Write the first one</Button>}>Write down how you do an operation while it is fresh.</Empty>}
    </div>
  );
}

/* ---------------- sign-off and export ---------------- */

function SignOff({ cases }: { cases: ProRecord[] }) {
  const { settings, toast } = useApp();
  const fields = useFieldDefs('case');
  const real = useMemo(() => cases.filter((c) => !c.isDemo), [cases]);
  const open = useMemo(() => real.filter((c) => !c.data.verification || c.data.verification === 'Self-recorded'), [real]);
  const people = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of open) if (c.data.supervisor) m.set(str(c.data.supervisor), (m.get(str(c.data.supervisor)) ?? 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1]);
  }, [open]);
  const [who, setWho] = useState('');
  const person = people.some(([p]) => p === who) ? who : people[0]?.[0] ?? '';
  const theirs = open.filter((c) => str(c.data.supervisor) === person);
  const [ask, setAsk] = useState(false);
  const [date, setDate] = useState(localISODate());
  const [busy, setBusy] = useState('');
  const years = [...new Set(real.map((c) => str(c.data.date).slice(0, 4)).filter(Boolean))].sort().reverse();
  const [year, setYear] = useState('all');
  const chosen = year === 'all' ? real : real.filter((c) => str(c.data.date).startsWith(year));
  const run = async (id: string, f: () => Promise<void>) => {
    setBusy(id);
    try {
      await f();
    } catch (e) {
      toast((e as Error).message, { tone: 'danger' });
    }
    setBusy('');
  };
  const slug = (s: string) => s.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  if (!real.length) return <Empty title="Nothing to export yet">Sign-off sheets and logbook summaries are made from your own operations. Demo entries are left out.</Empty>;
  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-line bg-surface p-5">
        <h2 className="text-xl font-bold">Get operations signed off</h2>
        {!open.length ? <p className="mt-1 text-muted">Every operation has been verified.</p> : !people.length ? <p className="mt-1 text-muted">{open.length === 1 ? '1 operation is self-recorded. Add its supervising consultant' : `${open.length} operations are self-recorded. Add the supervising consultant to them`} to make a sheet for signing.</p> : (
          <>
            <p className="mb-4 mt-1 text-muted">Print or send one sheet per consultant. When it comes back signed, mark them all at once.</p>
            <div className="flex flex-wrap items-center gap-2">
              <Select aria-label="Consultant" value={person} onChange={(e) => setWho(e.target.value)} className="!w-auto max-w-full">{people.map(([p, n]) => <option key={p} value={p}>{p} ({n})</option>)}</Select>
              <Button variant="primary" icon={busy === 'sheet' ? <Spinner /> : <PenLine size={18} />} onClick={() => void run('sheet', async () => {
                await saveFile(`Sign-off sheet ${slug(person)} ${localISODate()}.pdf`, await toPDF(buildSignOff(theirs, person, settings)), 'application/pdf');
                await logHistory('exported', `Sign-off sheet for ${person} (${theirs.length} cases)`);
              })}>Make the sheet</Button>
              <Button icon={<ShieldCheck size={18} />} onClick={() => setAsk(true)}>It’s signed</Button>
            </div>
          </>
        )}
      </section>

      <section className="rounded-3xl border border-line bg-surface p-5">
        <h2 className="text-xl font-bold">Export your logbook</h2>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Select aria-label="Year" value={year} onChange={(e) => setYear(e.target.value)} className="!w-auto"><option value="all">All years</option>{years.map((y) => <option key={y}>{y}</option>)}</Select>
          <Button variant="primary" icon={busy === 'pdf' ? <Spinner /> : <FileText size={18} />} onClick={() => void run('pdf', async () => {
            const model = buildReport({ title: `Surgical logbook summary${year === 'all' ? '' : ` ${year}`}`, sections: ['profile', 'logbook'], records: chosen, settings: { ...settings, logbookFormat: 'own' } });
            await saveFile(`Logbook summary ${year === 'all' ? localISODate() : year}.pdf`, await toPDF({ ...model, landscape: true }), 'application/pdf');
            await logHistory('exported', `Logbook summary ${year} (PDF, ${chosen.length} cases)`);
          })}>PDF summary</Button>
          <Button icon={<Download size={18} />} onClick={() => void run('csv', async () => {
            await saveFile(`Logbook ${year === 'all' ? localISODate() : year}.csv`, recordsToCSV(chosen, fields, await db.tags.toArray()), 'text/csv');
            await logHistory('exported', `Logbook ${year} (spreadsheet, ${chosen.length} cases)`);
          })}>Spreadsheet</Button>
        </div>
      </section>

      <ConfirmDialog open={ask} title={`Mark ${theirs.length} operation${theirs.length === 1 ? '' : 's'} as signed by ${person}?`} confirmLabel="Mark as signed" onCancel={() => setAsk(false)} body="Only do this when you have the signed sheet. Keep a scan of it in Portfolio → Qualifications." onConfirm={() => {
        setAsk(false);
        void run('mark', async () => {
          for (const c of theirs) await updateRecord(c.id, { data: { verification: 'Reviewed by supervisor', verifiedBy: person, verifiedOn: date } });
          toast(`${theirs.length} marked as signed`);
        });
      }}>
        <label className="mt-4 block space-y-1"><span className="text-sm font-medium">Date signed</span><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <ul className="mt-3 max-h-40 overflow-y-auto text-sm text-muted">{theirs.map((c) => <li key={c.id}>{formatDate(str(c.data.date), settings.dateFormat)} · {str(c.data.procedure)}</li>)}</ul>
      </ConfirmDialog>
    </div>
  );
}

export function Stat({ label, value, tone }: { label: string; value: number | string; tone?: 'warn' }) {
  return (
    <div className="rounded-2xl border border-line bg-surface px-4 py-3">
      <p className={cx('text-3xl font-extrabold tabular-nums', tone === 'warn' && 'text-warn')}>{value}</p>
      <p className="text-sm text-muted">{label}</p>
    </div>
  );
}
