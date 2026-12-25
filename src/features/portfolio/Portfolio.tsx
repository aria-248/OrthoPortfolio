import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, ChevronRight, Plus } from 'lucide-react';
import { useApp } from '@/app/state';
import { db } from '@/db/db';
import { Tile } from '@/components/brand';
import { RecordList } from '@/components/RecordList';
import { Button, Empty, PageHeader, Pill } from '@/components/ui';
import { MODULES, recordTitle } from '@/domain/modules';
import type { ProRecord, RecordType } from '@/domain/types';
import { addDays, localISODate, str } from '@/lib/util';
import { Stat } from '@/features/cases/Cases';
import { Exports } from './Exports';
import { SnapshotCard } from './Snapshot';
import { Tree, type Branch } from './Tree';

const AREAS: { id: string; type: RecordType; label: string; blurb: string }[] = [
  { id: 'clinical', type: 'clinical', label: 'Clinic and duties', blurb: 'Clinics, emergency and trauma duty, ward work and on-call. Totals only, never patient details.' },
  { id: 'audit', type: 'audit', label: 'Audit and quality', blurb: 'Audits, with what was measured, what changed and the result.' },
  { id: 'cpd', type: 'cpd', label: 'Courses and CPD', blurb: 'Conferences, courses, workshops and online learning.' },
  { id: 'teaching', type: 'teaching', label: 'Teaching and leadership', blurb: 'Lectures, bedside teaching, mentoring, committees and responsibilities.' },
  { id: 'achievements', type: 'achievement', label: 'Achievements', blurb: 'Awards, prizes, scholarships and selections.' },
  { id: 'documents', type: 'document', label: 'Qualifications', blurb: 'Your own certificates, registrations and letters.' },
];

export default function Portfolio({ tab }: { tab?: string }) {
  const all = useLiveQuery(() => db.records.filter((r) => !r.deletedAt).toArray(), []);
  if (!all) return null;
  if (!tab) return <Overview all={all} />;
  if (tab === 'cv') return <><Back /><PageHeader title="CV and spreadsheets" /><Exports /></>;
  return <Area tab={tab} all={all} />;
}

function Back() {
  const { navigate } = useApp();
  return <button type="button" onClick={() => navigate('portfolio')} className="mb-1 inline-flex h-10 items-center gap-1.5 font-medium text-muted hover:text-ink"><ArrowLeft size={17} /> Portfolio</button>;
}

function Overview({ all }: { all: ProRecord[] }) {
  const { navigate, settings } = useApp();
  const n = (...t: RecordType[]) => all.filter((r) => t.includes(r.type)).length;
  const sections = settings.customSections.filter((s) => !s.archived);
  const branches: Branch[] = useMemo(() => [
    { id: 'cases', label: 'Operations', type: 'case', count: n('case') },
    { id: 'research', label: 'Research', type: 'research', count: n('research', 'publication') },
    { id: 'teaching', label: 'Teaching', type: 'teaching', count: n('teaching') },
    { id: 'audit', label: 'Audit', type: 'audit', count: n('audit') },
    { id: 'cpd', label: 'Courses', type: 'cpd', count: n('cpd') },
    { id: 'clinical', label: 'Clinic', type: 'clinical', count: n('clinical') },
    { id: 'achievements', label: 'Achievements', type: 'achievement', count: n('achievement') },
  ], [all]); // eslint-disable-line react-hooks/exhaustive-deps
  const open = (id: string) => navigate(id === 'cases' || id === 'research' ? id : `portfolio-${id}`);
  const latest = (t: RecordType, section?: string) => {
    const k = MODULES[t].dateKey ?? '';
    return all.filter((r) => r.type === t && (!section || r.data.sectionId === section)).sort((a, b) => (str(b.data[k]) || b.createdAt).localeCompare(str(a.data[k]) || a.createdAt))[0];
  };
  const row = (id: string, type: RecordType, label: string, section?: string) => {
    const last = latest(type, section);
    const count = all.filter((r) => r.type === type && (!section || r.data.sectionId === section)).length;
    return (
      <li key={id}><button type="button" onClick={() => navigate(`portfolio-${id}`)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-raised">
        <Tile type={type} />
        <span className="min-w-0 flex-1"><span className="block font-semibold">{label}</span><span className="block truncate text-sm text-muted">{last ? `Latest: ${recordTitle(type, last.data)}` : 'Nothing yet'}</span></span>
        {count > 0 && <span className="tabular-nums text-muted">{count}</span>}
        <ChevronRight size={17} className="text-muted" />
      </button></li>
    );
  };
  return (
    <div>
      <PageHeader title="Portfolio" subtitle="Your whole record. Tap a branch to open it." />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <section className="rounded-2xl border border-line bg-surface px-2 pb-3 pt-1"><Tree branches={branches} roots={{ label: 'Qualifications', count: n('document') }} onOpen={open} /></section>
        <div className="space-y-5">
          <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
            {AREAS.map((a) => row(a.id, a.type, a.label))}
            {sections.map((x) => row(`custom-${x.id}`, 'custom', x.label, x.id))}
          </ul>
        </div>
        <div className="lg:col-span-2"><SnapshotCard records={all} /></div>
      </div>
      <p className="mt-6 text-sm text-muted">
        Need another kind of record?{' '}
        <button type="button" className="font-medium text-accent underline underline-offset-2" onClick={() => navigate('settings-custom')}>Add your own section or field</button>
      </p>
    </div>
  );
}

function Area({ tab, all }: { tab: string; all: ProRecord[] }) {
  const { openEditor, settings } = useApp();
  const current = AREAS.find((t) => t.id === tab);
  const section = current ? undefined : settings.customSections.find((s) => !s.archived && `custom-${s.id}` === tab);
  const type: RecordType = current?.type ?? 'custom';
  if (!current && !section) return <><Back /><Empty title="Section not found" /></>;
  const rows = all
    .filter((r) => r.type === type && (type !== 'custom' || r.data.sectionId === section?.id))
    .sort((a, b) => {
      const k = MODULES[type].dateKey ?? '';
      return str(b.data[k]).localeCompare(str(a.data[k])) || b.updatedAt.localeCompare(a.updatedAt);
    });
  return (
    <div>
      <Back />
      <PageHeader
        title={current?.label ?? section!.label}
        subtitle={current?.blurb}
        actions={
          <Button variant="primary" icon={<Plus size={18} />} onClick={() => openEditor({ type, quick: type !== 'document', sectionId: section?.id, defaults: MODULES[type].dateKey && type !== 'document' ? { [MODULES[type].dateKey!]: localISODate() } : undefined })}>
            Add {section ? 'entry' : MODULES[type].label.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())}
          </Button>
        }
      />
      {type === 'cpd' && <CpdSummary rows={rows} />}
      {type === 'document' && <DocumentAlerts rows={rows} />}
      <RecordList
        records={rows}
        groupByMonth={type !== 'document' && rows.length > 8}
        renderExtra={(r) => <Extra r={r} />}
        empty={
          <Empty title={`No ${section ? 'entries' : MODULES[type].plural.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())} yet`}>
            {type === 'document' ? 'Add your degree, registration and other certificates, with a photo or PDF of each.' : 'Use the microphone or the Add button.'}
          </Empty>
        }
      />
    </div>
  );
}

function Extra({ r }: { r: ProRecord }) {
  if (r.type === 'document') {
    const exp = str(r.data.expiryDate);
    const today = localISODate();
    if (exp && exp < today) return <Pill tone="danger">Expired</Pill>;
    if (exp && exp <= localISODate(addDays(new Date(), 90))) return <Pill tone="warn">Expires soon</Pill>;
    if (r.data.verification && r.data.verification !== 'Not verified') return <Pill tone="ok">{str(r.data.verification)}</Pill>;
    if (!r.attachments?.length) return <Pill>No file</Pill>;
  }
  if (r.type === 'audit' && Array.isArray(r.data.cycles) && r.data.cycles.length > 1) return <Pill tone="accent">{r.data.cycles.length} cycles</Pill>;
  return null;
}

function CpdSummary({ rows }: { rows: ProRecord[] }) {
  const y = String(new Date().getFullYear());
  const stats = useMemo(() => {
    const thisYear = rows.filter((r) => str(r.data.date).startsWith(y));
    return {
      n: thisYear.length,
      hours: thisYear.reduce((a, r) => a + (Number(r.data.durationHours) || 0), 0),
      credits: thisYear.reduce((a, r) => a + (Number(r.data.credits) || 0), 0),
      reflections: rows.filter((r) => !str(r.data.reflection).trim()).length,
    };
  }, [rows, y]);
  if (!rows.length) return null;
  return (
    <div className="mb-6 grid gap-3 sm:grid-cols-4">
      <Stat label={`Activities in ${y}`} value={stats.n} />
      <Stat label="Hours recorded" value={stats.hours} />
      <Stat label="CME credits recorded" value={stats.credits} />
      <Stat label="Without a reflection" value={stats.reflections} tone={stats.reflections ? 'warn' : undefined} />
    </div>
  );
}

function DocumentAlerts({ rows }: { rows: ProRecord[] }) {
  const today = localISODate();
  const soon = rows.filter((r) => str(r.data.expiryDate) && str(r.data.expiryDate) <= localISODate(addDays(new Date(), 90)));
  if (!soon.length) return null;
  return (
    <p className="mb-5 rounded-xl bg-warn/10 px-4 py-3 text-sm">
      {soon.filter((r) => str(r.data.expiryDate) < today).length ? 'Some documents have expired. ' : ''}
      {soon.length} document{soon.length > 1 ? 's' : ''} expire{soon.length > 1 ? '' : 's'} within 90 days or already have.
    </p>
  );
}
