import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, ArrowLeft, CalendarPlus, ExternalLink, FileText, Pencil, Plus } from 'lucide-react';
import { useApp } from '@/app/state';
import { db } from '@/db/db';
import { addTaxonomyItem, createRecord } from '@/db/repo';
import { RecordList } from '@/components/RecordList';
import { useTaxonomyLabels } from '@/components/RecordForm';
import { Button, Empty, Notice, PageHeader, Pill, Tabs } from '@/components/ui';
import { recordTitle } from '@/domain/modules';
import type { OfficialSource } from '@/domain/seed';
import type { ProRecord } from '@/domain/types';
import { addDays, cx, daysBetween, formatDate, localISODate, parseLocalDate, str } from '@/lib/util';
import { saveFile } from '@/services/platform/host';
import { datesICS } from '@/services/calendar';
import { money, offerNumbers } from '@/services/stats';
import { Exports } from '@/features/portfolio/Exports';
import { CareerSettings, CareerSetup } from './Setup';
import { AimCard } from './Aim';
import { Chip } from '@/features/research/Research';

type View = 'countries' | 'applications' | 'offers' | 'exports' | 'settings';

/** Everything about working or training elsewhere lives here and nowhere else in the app. */
export default function Career({ tab }: { tab?: string }) {
  const { navigate, settings } = useApp();
  const used = useLiveQuery(() => db.records.where('type').anyOf('pathway', 'application', 'offer').filter((r) => !r.deletedAt).count(), []);
  if (used === undefined) return null;
  if (!settings.careerSetup && !used) return <CareerSetup />;
  if (tab?.startsWith('country-')) return <CountryDashboard id={tab.slice('country-'.length)} />;
  const view: View = (['applications', 'offers', 'exports', 'settings'] as const).find((v) => v === tab) ?? 'countries';
  return (
    <div>
      <PageHeader title="Career" subtitle="Fellowships, posts and working in another country." />
      <Tabs
        label="Career section"
        value={view}
        onChange={(v) => navigate(v === 'countries' ? 'career' : `career-${v}`)}
        tabs={[
          { value: 'countries', label: 'Countries' },
          { value: 'applications', label: 'Applications' },
          { value: 'offers', label: 'Offers' },
          { value: 'exports', label: 'CV' },
          { value: 'settings', label: 'Set up' },
        ]}
      />
      {view === 'countries' && <><AimCard /><ComingUp /><Countries /></>}
      {view === 'applications' && <Applications />}
      {view === 'offers' && <Offers />}
      {view === 'exports' && <Exports career />}
      {view === 'settings' && <CareerSettings />}
    </div>
  );
}

/** Deadlines, interviews and follow-ups */
export function upcomingDates(records: ProRecord[], now: Date, horizon = 45): { r: ProRecord; date: string; label: string }[] {
  const today = localISODate(now);
  const until = localISODate(addDays(now, horizon));
  const out: { r: ProRecord; date: string; label: string }[] = [];
  for (const r of records) {
    const add = (v: unknown, label: string) => {
      const s = str(v);
      if (s && s >= today && s <= until) out.push({ r, date: s, label });
    };
    if (r.type === 'application' && !['Rejected', 'Withdrawn', 'Accepted'].includes(str(r.data.status))) {
      add(r.data.deadline, 'Deadline');
      add(r.data.interviewDate, 'Interview');
      add(r.data.followUpDate, 'Follow up');
    }
    if (r.type === 'requirement' && r.data.personalStatus !== 'Done') add(r.data.deadline, 'Deadline');
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

function ComingUp() {
  const { openRecord, settings } = useApp();
  const records = useLiveQuery(() => db.records.where('type').anyOf('application', 'requirement').filter((r) => !r.deletedAt).toArray(), []) ?? [];
  const dates = upcomingDates(records, new Date()).slice(0, 4);
  if (!dates.length) return null;
  return (
    <section className="mb-5 rounded-2xl border border-line bg-surface p-4">
      <h2 className="mb-1 font-bold">Coming up</h2>
      <ul>
        {dates.map((d) => (
          <li key={d.r.id + d.label}><button type="button" onClick={() => openRecord(d.r.id)} className="flex w-full items-baseline gap-3 rounded-xl py-2 text-left hover:bg-raised">
            <span className="w-28 shrink-0 text-sm font-semibold text-accent">{formatDate(d.date, settings.dateFormat)}</span><span className="min-w-0 flex-1 truncate">{recordTitle(d.r.type, d.r.data)}</span><span className="text-sm text-muted">{d.label}</span>
          </button></li>
        ))}
      </ul>
    </section>
  );
}

/* ---------------- staleness ---------------- */

export function verificationState(r: ProRecord, staleMonths: number): 'unverified' | 'stale' | 'ok' {
  const d = parseLocalDate(str(r.data.lastVerified));
  if (!d) return 'unverified';
  return daysBetween(d, new Date()) > staleMonths * 30.5 ? 'stale' : 'ok';
}

/* ---------------- countries ---------------- */

function Countries() {
  const { settings, navigate, toast } = useApp();
  const pathways = useLiveQuery(() => db.records.where('type').equals('pathway').filter((r) => !r.deletedAt).toArray(), []) ?? [];
  const reqs = useLiveQuery(() => db.records.where('type').equals('requirement').filter((r) => !r.deletedAt).toArray(), []) ?? [];
  const countries = useTaxonomyLabels('country');
  const [adding, setAdding] = useState('');
  const have = new Set(pathways.map((p) => str(p.data.country)));
  const suggested = [...settings.profile.destinations, ...countries].filter((c, i, a) => a.indexOf(c) === i && !have.has(c));

  const create = async (country: string) => {
    if (!country.trim()) return;
    await addTaxonomyItem('country', country.trim());
    const rec = await createRecord('pathway', { country: country.trim(), status: 'Researching', goal: 'Exploring' });
    toast(`${country} added`);
    navigate(`career-country-${rec.id}`);
  };

  return (
    <div className="space-y-8">
      <Notice tone="neutral" icon={<AlertTriangle size={18} />}>
        Registration rules, specialist recognition and fees change. This tracker holds only what you record from official sources, with the date you checked. It never assumes an Indian MS or DNB leads to specialist or consultant recognition anywhere.
      </Notice>
      {pathways.length > 0 && (
        <ul className="grid gap-3 sm:grid-cols-2">
          {pathways
            .sort((a, b) => ['High', 'Medium', 'Low', ''].indexOf(str(a.data.priority)) - ['High', 'Medium', 'Low', ''].indexOf(str(b.data.priority)))
            .map((p) => {
              const rs = reqs.filter((r) => r.parentId === p.id);
              const done = rs.filter((r) => r.data.personalStatus === 'Done' || r.data.personalStatus === 'Not applicable').length;
              const needs = rs.filter((r) => verificationState(r, settings.staleMonths) !== 'ok').length;
              return (
                <li key={p.id}>
                  <button type="button" onClick={() => navigate(`career-country-${p.id}`)} className="w-full rounded-2xl border border-line bg-surface p-5 text-left hover:border-accent/50 transition-colors">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-lg font-semibold">{str(p.data.country)}</span>
                      {p.isDemo ? <Pill tone="warn">Demo</Pill> : p.data.priority ? <Pill tone={p.data.priority === 'High' ? 'accent' : 'neutral'}>{str(p.data.priority)}</Pill> : null}
                    </div>
                    <p className="text-sm text-muted">{[p.data.goal, p.data.status].filter(Boolean).join(' · ')}</p>
                    <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-raised">
                      <div className="h-full bg-accent/70" style={{ width: rs.length ? `${(done / rs.length) * 100}%` : '0%' }} />
                    </div>
                    <p className="mt-2 text-sm text-muted">
                      {rs.length ? `${done} of ${rs.length} requirements done` : 'No requirements recorded yet'}
                      {needs ? <span className="text-warn"> · {needs} to verify</span> : null}
                    </p>
                  </button>
                </li>
              );
            })}
        </ul>
      )}
      <section>
        <h2 className="mb-3 text-sm font-semibold text-muted">{pathways.length ? 'Add another country' : 'Start a country pathway'}</h2>
        <div className="flex flex-wrap gap-2">
          {suggested.slice(0, 12).map((c) => (
            <Button key={c} size="sm" icon={<Plus size={14} />} onClick={() => void create(c)}>
              {c}
            </Button>
          ))}
        </div>
        <form
          className="mt-3 flex max-w-sm gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void create(adding).then(() => setAdding(''));
          }}
        >
          <input value={adding} onChange={(e) => setAdding(e.target.value)} aria-label="Another country" placeholder="Another country…" className="h-10 flex-1 rounded-lg border border-line bg-surface px-3 focus:border-accent focus:outline-none" />
          <Button size="sm" type="submit" className="h-10" disabled={!adding.trim()}>
            Add
          </Button>
        </form>
      </section>
    </div>
  );
}

function CountryDashboard({ id }: { id: string }) {
  const { settings, navigate, openEditor, openRecord } = useApp();
  const p = useLiveQuery(() => db.records.get(id), [id]);
  const reqs = useLiveQuery(() => db.records.where('parentId').equals(id).filter((r) => !r.deletedAt && r.type === 'requirement').toArray(), [id]) ?? [];
  const apps = useLiveQuery(() => db.records.where('type').equals('application').filter((r) => !r.deletedAt).toArray(), []) ?? [];
  const cats = useTaxonomyLabels('requirementCategory');
  const countryItem = useLiveQuery(async () => (p ? (await db.taxonomy.where('kind').equals('country').toArray()).find((c) => c.label === p.data.country) : undefined), [p?.data.country]);
  if (p === undefined) return null;
  if (!p) return <Empty title="Country not found" action={<Button onClick={() => navigate('career')}>Back</Button>} />;
  const country = str(p.data.country);
  const sources = ((countryItem?.meta?.sources as OfficialSource[] | undefined) ?? []).filter(Boolean);
  const myApps = apps.filter((a) => str(a.data.country) === country);

  return (
    <div className="space-y-8">
      <div>
        <button type="button" onClick={() => navigate('career')} className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
          <ArrowLeft size={16} /> Countries
        </button>
        <PageHeader
          title={country}
          subtitle={[p.data.goal, p.data.status, p.data.priority ? `${str(p.data.priority)} priority` : ''].filter(Boolean).join(' · ')}
          actions={
            <>
              <Button icon={<Pencil size={16} />} onClick={() => openEditor({ type: 'pathway', id })}>
                Edit
              </Button>
              <Button icon={<FileText size={16} />} onClick={() => navigate('career-exports')}>
                CV for {country}
              </Button>
            </>
          }
        />
        {p.isDemo && <Pill tone="warn">Demo</Pill>}
      </div>

      {sources.length > 0 && (
        <section className="rounded-2xl border border-line bg-surface p-5">
          <h2 className="font-semibold">Where to check</h2>
          <p className="mt-1 text-sm text-muted">Starting points only — bodies commonly involved. Confirm the right authority and current rules on each site, then record what you find below.</p>
          <ul className="mt-3 space-y-1.5">
            {sources.map((s) => (
              <li key={s.org} className="text-sm">
                {s.url ? (
                  <a href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-accent hover:underline">
                    {s.org} <ExternalLink size={13} />
                  </a>
                ) : (
                  <span>{s.org}</span>
                )}
                {s.note && <span className="text-muted"> · {s.note}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2 className="mb-1 text-lg font-semibold">Requirements</h2>
        <p className="mb-4 text-sm text-muted">
          Record each requirement as the source states it, with its URL and the date you last checked. Entries older than {settings.staleMonths} months are flagged for re-verification.
        </p>
        <div className="space-y-2">
          {cats.map((cat) => {
            const rs = reqs.filter((r) => r.data.category === cat);
            return (
              <div key={cat} className="rounded-xl border border-line bg-surface">
                <div className="flex items-center gap-3 px-4 py-2.5">
                  <span className="flex-1 font-medium">{cat}</span>
                  {!rs.length && <span className="text-sm text-muted">Not researched</span>}
                  <Button size="sm" variant="ghost" aria-label={`Add requirement: ${cat}`} icon={<Plus size={16} />} onClick={() => openEditor({ type: 'requirement', parentId: id, quick: true, defaults: { category: cat, infoType: 'Official requirement', personalStatus: 'Not started', lastVerified: localISODate() } })}>
                    Add
                  </Button>
                </div>
                {rs.length > 0 && (
                  <ul className="divide-y divide-line border-t border-line">
                    {rs.map((r) => {
                      const v = verificationState(r, settings.staleMonths);
                      return (
                        <li key={r.id}>
                          <button type="button" onClick={() => openRecord(r.id)} className="w-full px-4 py-3 text-left hover:bg-raised/60">
                            <p className="line-clamp-2">{str(r.data.requirement)}</p>
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                              <Pill tone={r.data.infoType === 'Official requirement' ? 'accent' : 'neutral'}>{str(r.data.infoType) || 'Unspecified'}</Pill>
                              <Pill tone={r.data.personalStatus === 'Done' ? 'ok' : r.data.personalStatus === 'Blocked' ? 'danger' : 'neutral'}>{str(r.data.personalStatus) || 'Not started'}</Pill>
                              {v === 'unverified' && <Pill tone="warn">No verification date</Pill>}
                              {v === 'stale' && <Pill tone="warn">Re-verify · checked {formatDate(str(r.data.lastVerified), settings.dateFormat)}</Pill>}
                              {v === 'ok' && <span className="text-muted">Checked {formatDate(str(r.data.lastVerified), settings.dateFormat)}</span>}
                              {r.data.sourceOrg ? <span className="text-muted">· {str(r.data.sourceOrg)}</span> : null}
                              {!r.data.sourceUrl && r.data.infoType === 'Official requirement' && <Pill tone="warn">No source URL</Pill>}
                            </div>
                            {r.data.nextAction ? <p className="mt-1 text-sm text-muted">Next: {str(r.data.nextAction)}</p> : null}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Applications in {country}</h2>
          <Button size="sm" icon={<Plus size={16} />} onClick={() => openEditor({ type: 'application', quick: true, defaults: { country, status: 'Planned' } })}>
            Add
          </Button>
        </div>
        <RecordList records={myApps} renderExtra={(r) => <Pill>{str(r.data.status)}</Pill>} empty={<p className="text-sm text-muted">None yet.</p>} />
      </section>
    </div>
  );
}

/* ---------------- applications ---------------- */

function Applications() {
  const { openEditor } = useApp();
  const apps = useLiveQuery(() => db.records.where('type').equals('application').filter((r) => !r.deletedAt).toArray(), []) ?? [];
  const statuses = useTaxonomyLabels('applicationStatus');
  const [kind, setKind] = useState('');
  const kinds = ['Fellowship', 'Registrar', 'Specialist', 'Consultant', 'Research', 'Observership', 'Other'];
  const shown = apps
    .filter((a) => !kind || a.data.roleKind === kind)
    .sort((a, b) => statuses.indexOf(str(a.data.status)) - statuses.indexOf(str(b.data.status)) || str(b.data.appliedOn).localeCompare(str(a.data.appliedOn)));
  const today = localISODate();
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1.5 overflow-x-auto scrollbar-none" role="group" aria-label="Filter by application kind">
          <Chip active={!kind} onClick={() => setKind('')}>
            All {apps.length}
          </Chip>
          {kinds.map((k) => {
            const n = apps.filter((a) => a.data.roleKind === k).length;
            return n ? (
              <Chip key={k} active={kind === k} onClick={() => setKind(kind === k ? '' : k)}>
                {k} <span className="text-muted">{n}</span>
              </Chip>
            ) : null;
          })}
        </div>
        <DatesButton />
        <Button className="ml-auto" variant="primary" icon={<Plus size={18} />} onClick={() => openEditor({ type: 'application', quick: true, defaults: { status: 'Planned', ...(kind ? { roleKind: kind } : {}) } })}>
          Add application
        </Button>
      </div>
      <RecordList
        records={shown}
        renderExtra={(r) => {
          const fu = str(r.data.followUpDate);
          return (
            <>
              <Pill tone={r.data.status === 'Offer' || r.data.status === 'Accepted' ? 'ok' : r.data.status === 'Rejected' || r.data.status === 'Withdrawn' ? 'neutral' : 'accent'}>{str(r.data.status) || 'Planned'}</Pill>
              {fu && fu <= today && !['Accepted', 'Rejected', 'Withdrawn'].includes(str(r.data.status)) && <Pill tone="warn">Follow up</Pill>}
            </>
          );
        }}
        empty={<Empty title="No applications yet">Track fellowship, registrar, specialist and consultant applications separately, each with its documents, interview and follow-up date.</Empty>}
      />
    </div>
  );
}

function DatesButton() {
  const { toast } = useApp();
  const records = useLiveQuery(() => db.records.where('type').anyOf('application', 'requirement').filter((r) => !r.deletedAt && !r.isDemo).toArray(), []) ?? [];
  const dates = upcomingDates(records, new Date(), 400);
  if (!dates.length) return null;
  return (
    <Button icon={<CalendarPlus size={18} />} onClick={() => void saveFile('Career dates.ics', datesICS(dates.map((d) => ({ date: d.date, title: `${d.label}: ${recordTitle(d.r.type, d.r.data)}` }))), 'text/calendar').then(() => toast('Open the file to add them to your calendar'), (e: Error) => toast(e.message))}>
      {dates.length} date{dates.length > 1 ? 's' : ''} to my calendar
    </Button>
  );
}

/* ---------------- offers ---------------- */

function Offers() {
  const { openEditor, openRecord, settings } = useApp();
  const offers = useLiveQuery(() => db.records.where('type').equals('offer').filter((r) => !r.deletedAt).toArray(), []) ?? [];
  const [sel, setSel] = useState<string[]>([]);
  const chosen = offers.filter((o) => sel.includes(o.id));
  const cols = chosen.length ? chosen : offers.slice(0, 4);
  const home = settings.homeCurrency;
  const rows: [string, (r: ProRecord) => string][] = [
    ['Gross salary (annual)', (r) => money(Number(r.data.grossAnnual) || 0, str(r.data.currency))],
    ['Take-home (monthly)', (r) => money(offerNumbers(r.data).monthlyTakeHome, str(r.data.currency))],
    ['Living costs (monthly)', (r) => money(offerNumbers(r.data).monthlyExpenses, str(r.data.currency))],
    ['Savings (monthly)', (r) => money(offerNumbers(r.data).monthlySavings, str(r.data.currency))],
    ['Savings (annual)', (r) => money(offerNumbers(r.data).annualSavings, str(r.data.currency))],
    [`Savings (annual, ${home})`, (r) => (offerNumbers(r.data).home ? money(offerNumbers(r.data).home!.annualSavings, home) : 'Add exchange rate')],
    ['One-off costs', (r) => money(offerNumbers(r.data).oneOffCosts, str(r.data.currency))],
    ['Payback of one-off costs', (r) => {
      const p = offerNumbers(r.data).paybackMonths;
      return p === null ? 'Not recovered from savings' : p === 0 ? 'No one-off costs' : `${p} months`;
    }],
    ['Employer pension (annual)', (r) => (r.data.pensionPct ? money(offerNumbers(r.data).pensionAnnual, str(r.data.currency)) : '—')],
    ['Annual leave', (r) => (r.data.annualLeaveDays ? `${str(r.data.annualLeaveDays)} days` : '—')],
    ['Weekly hours', (r) => str(r.data.weeklyHours) || '—'],
    ['On-call', (r) => str(r.data.onCall) || '—'],
    ['Exchange rate', (r) => (r.data.fxToHome ? `1 ${str(r.data.currency)} = ${str(r.data.fxToHome)} ${home}${r.data.fxDate ? ` (${formatDate(str(r.data.fxDate), settings.dateFormat)}${r.data.fxSource ? `, ${str(r.data.fxSource)}` : ''})` : ''}` : '—')],
  ];
  return (
    <div className="space-y-6">
      <Notice tone="neutral" icon={<AlertTriangle size={18} />}>
        Every figure here is entered by you and every result is a rough estimate from your own assumptions — not a guaranteed outcome and not financial or investment advice. Check tax with a local calculator or adviser.
      </Notice>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" icon={<Plus size={18} />} onClick={() => openEditor({ type: 'offer', quick: false })}>
          Add offer or scenario
        </Button>
        <span className="text-sm text-muted">Home currency: {home} (change in Settings)</span>
      </div>
      {offers.length === 0 ? (
        <Empty title="No offers or scenarios yet">Enter a salary, tax estimate and living costs to compare countries or offers side by side.</Empty>
      ) : (
        <>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Choose offers to compare">
            {offers.map((o) => (
              <Chip key={o.id} active={sel.includes(o.id)} onClick={() => setSel((s) => (s.includes(o.id) ? s.filter((x) => x !== o.id) : [...s, o.id].slice(-4)))}>
                {recordTitle('offer', o.data)}
              </Chip>
            ))}
          </div>
          <div className="overflow-x-auto rounded-xl border border-line bg-surface">
            <table className="w-full min-w-[540px] text-sm">
              <thead>
                <tr className="border-b border-line">
                  <th className="px-4 py-3 text-left font-medium text-muted" />
                  {cols.map((c) => (
                    <th key={c.id} className="px-4 py-3 text-left font-semibold">
                      <button type="button" className="hover:underline text-left" onClick={() => openRecord(c.id)}>
                        {recordTitle('offer', c.data)}
                      </button>
                      <span className="block text-xs font-normal text-muted">{[c.data.country, c.data.currency].filter(Boolean).join(' · ')}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(([label, fn]) => (
                  <tr key={label} className="border-b border-line last:border-0">
                    <td className="px-4 py-2.5 text-muted">{label}</td>
                    {cols.map((c) => (
                      <td key={c.id} className={cx('px-4 py-2.5 tabular-nums', label.startsWith('Savings') && 'font-medium')}>
                        {fn(c)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {cols.some((c) => c.data.assumptions) && (
            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-muted">Your assumptions</h3>
              {cols
                .filter((c) => c.data.assumptions)
                .map((c) => (
                  <p key={c.id} className="text-sm">
                    <span className="font-medium">{recordTitle('offer', c.data)}:</span> {str(c.data.assumptions)}
                  </p>
                ))}
            </section>
          )}
        </>
      )}
    </div>
  );
}
