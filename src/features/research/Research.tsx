import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Download, Plus } from 'lucide-react';
import { useApp } from '@/app/state';
import { db } from '@/db/db';
import { logHistory, updateRecord, ValidationError } from '@/db/repo';
import { useTaxonomyLabels } from '@/components/RecordForm';
import { useFieldDefs } from '@/components/RecordEditor';
import { RecordList } from '@/components/RecordList';
import { hue } from '@/components/brand';
import { Button, Empty, PageHeader, Pill, Tabs } from '@/components/ui';
import { PUBLICATION_STATUS } from '@/domain/modules';
import type { ProRecord } from '@/domain/types';
import { cx, str } from '@/lib/util';
import { recordsToCSV } from '@/services/export/csv';
import { toPDF } from '@/services/export/doc';
import { buildReport } from '@/services/export/report';
import { saveFile } from '@/services/platform/host';

export default function Research({ tab }: { tab?: string }) {
  const { navigate, openEditor } = useApp();
  const view = tab === 'publications' ? 'publications' : 'projects';
  const projects = useLiveQuery(() => db.records.where('type').equals('research').filter((r) => !r.deletedAt).toArray(), []) ?? [];
  const pubs = useLiveQuery(() => db.records.where('type').equals('publication').filter((r) => !r.deletedAt).toArray(), []) ?? [];
  return (
    <div>
      <PageHeader
        title="Research"
        subtitle="Projects and publications."
        actions={
          <Button variant="primary" icon={<Plus size={18} />} onClick={() => openEditor({ type: view === 'publications' ? 'publication' : 'research', quick: true })}>
            {view === 'publications' ? 'Add publication' : 'New project'}
          </Button>
        }
      />
      <Tabs
        label="Research view"
        value={view}
        onChange={(v) => navigate(v === 'projects' ? 'research' : 'research-publications')}
        tabs={[
          { value: 'projects', label: 'Projects', count: projects.length },
          { value: 'publications', label: 'Publications', count: pubs.length },
        ]}
      />
      {view === 'projects' ? <Projects projects={projects} /> : <Publications pubs={pubs} />}
    </div>
  );
}

function Projects({ projects }: { projects: ProRecord[] }) {
  const { openEditor } = useApp();
  const stages = useTaxonomyLabels('researchStage');
  const [stage, setStage] = useState<string>('');
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of projects) m.set(str(p.data.stage), (m.get(str(p.data.stage)) ?? 0) + 1);
    return m;
  }, [projects]);
  const shown = projects
    .filter((p) => !stage || p.data.stage === stage)
    .sort((a, b) => stages.indexOf(str(a.data.stage)) - stages.indexOf(str(b.data.stage)) || b.updatedAt.localeCompare(a.updatedAt));
  if (!projects.length)
    return (
      <Empty title="No research projects yet" action={<Button variant="primary" onClick={() => openEditor({ type: 'research', quick: true })}>Start a project</Button>}>
        Dictate “Discussed a retrospective study on PFNA outcomes with my HOD” and it becomes a project at the Idea stage.
      </Empty>
    );
  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-line bg-surface p-3">
        <StagePath stages={stages} counts={counts} selected={stage} onPick={(x) => setStage(stage === x ? '' : x)} />
        <p className="text-center text-sm text-muted">{stage ? <button type="button" className="font-semibold text-accent underline underline-offset-2" onClick={() => setStage('')}>Show every stage</button> : 'From idea to published. Tap a stage to see its projects.'}</p>
      </section>
      <RecordList records={shown} renderRight={(r) => <StageDots stage={str(r.data.stage)} stages={stages} />} empty={<Empty title="No projects at this stage" />} />
    </div>
  );
}

/** The stages as stepping stones along a winding path */
function StagePath({ stages, counts, selected, onPick }: { stages: string[]; counts: Map<string, number>; selected: string; onPick: (s: string) => void }) {
  const PER = 4;
  const at = (i: number) => {
    const row = Math.floor(i / PER);
    const k = i % PER;
    return { x: 45 + (row % 2 ? PER - 1 - k : k) * 90, y: 34 + row * 88 + (k % 2 ? 9 : 0) };
  };
  const pts = stages.map((_, i) => at(i));
  const road = pts.map((p, i) => {
    if (!i) return `M${p.x} ${p.y}`;
    const q = pts[i - 1];
    if (i % PER) return `C${(q.x + p.x) / 2} ${q.y} ${(q.x + p.x) / 2} ${p.y} ${p.x} ${p.y}`;
    const out = q.x > 180 ? 1 : -1;
    return `C${q.x + out * 42} ${q.y + 14} ${p.x + out * 42} ${p.y - 14} ${p.x} ${p.y}`;
  }).join('');
  return (
    <svg viewBox={`0 0 360 ${Math.ceil(stages.length / PER) * 88 + 2}`} style={hue('research')} className="mx-auto block w-full max-w-[34rem]" role="group" aria-label="Research stages">
      <path d={road} fill="none" stroke="rgb(var(--raised))" strokeWidth="15" strokeLinecap="round" />
      <path d={road} fill="none" stroke="rgb(var(--line))" strokeWidth="2" strokeDasharray="1 8" strokeLinecap="round" />
      {stages.map((s, i) => {
        const n = counts.get(s) ?? 0;
        const p = pts[i];
        const words = s.split(' ');
        const lines = s.length > 11 && words.length > 1 ? [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')] : [s];
        return (
          <g key={s} role="button" tabIndex={0} aria-pressed={selected === s} aria-label={n ? `${n} ${s}: project${n === 1 ? '' : 's'} at this stage` : `${s}: no projects`} className="cursor-pointer" onClick={() => onPick(s)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onPick(s))}>
            <rect x={p.x - 42} y={p.y - 26} width="84" height="78" fill="transparent" />
            {selected === s && <circle cx={p.x} cy={p.y} r="25" fill="none" stroke="rgb(var(--ink))" strokeWidth="2.5" />}
            <circle cx={p.x} cy={p.y} r={n ? 20 : 12} fill={n ? 'rgb(var(--h))' : 'rgb(var(--surface))'} stroke={n ? 'none' : 'rgb(var(--muted))'} strokeWidth="1.6" />
            {n > 0 && <text x={p.x} y={p.y + 6} textAnchor="middle" fontSize="17" fontWeight="700" fill="rgb(var(--tile-ink))">{`${n} `}</text>}
            {lines.map((l, k) => <text key={l} x={p.x} y={p.y + 37 + k * 13} textAnchor="middle" fontSize="12" fontWeight={n ? 600 : 400} fill={n ? 'rgb(var(--ink))' : 'rgb(var(--muted))'} stroke="rgb(var(--surface))" strokeWidth="4" strokeLinejoin="round" paintOrder="stroke">{`${l} `}</text>)}
          </g>
        );
      })}
    </svg>
  );
}

export function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={active} onClick={onClick} className={cx('inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm', active ? 'border-accent bg-accent/10 text-ink font-medium' : 'border-line text-muted hover:text-ink')}>
      {children}
    </button>
  );
}

function StageDots({ stage, stages }: { stage: string; stages: string[] }) {
  const i = stages.indexOf(stage);
  return (
    <span className="hidden md:flex items-center gap-1" aria-label={`Stage ${i + 1} of ${stages.length}: ${stage}`}>
      {stages.map((s, j) => (
        <span key={s} className={cx('h-1.5 w-3 rounded-full', j <= i ? 'bg-accent/70' : 'bg-line')} />
      ))}
    </span>
  );
}

/** Stage progression with the publication safeguard. Used in the project detail view. */
export function StageStepper({ record }: { record: ProRecord }) {
  const { toast, openEditor } = useApp();
  const stages = useTaxonomyLabels('researchStage');
  const cur = stages.indexOf(str(record.data.stage));
  const next = stages[cur + 1];
  const move = async (to: string) => {
    try {
      await updateRecord(record.id, { data: { stage: to } });
      toast(`Moved to ${to}`);
    } catch (e) {
      if (e instanceof ValidationError) {
        toast(e.errors[0], { action: { label: 'Add details', run: () => openEditor({ type: 'research', id: record.id }) } });
      }
    }
  };
  return (
    <div className="space-y-3">
      <ol className="flex flex-wrap gap-1.5" aria-label="Project stages">
        {stages.map((s, j) => (
          <li key={s}>
            <button type="button" onClick={() => void move(s)} aria-current={j === cur ? 'step' : undefined} className={cx('rounded-full px-2.5 py-1 text-xs font-medium', j === cur ? 'bg-accent text-accent-ink' : j < cur ? 'bg-accent/12 text-accent' : 'bg-raised text-muted hover:text-ink')}>
              {s}
            </button>
          </li>
        ))}
      </ol>
      {next && (
        <Button size="sm" onClick={() => void move(next)}>
          Move to {next}
        </Button>
      )}
    </div>
  );
}

function Publications({ pubs }: { pubs: ProRecord[] }) {
  const { openEditor, settings, toast } = useApp();
  const fields = useFieldDefs('publication');
  const order = PUBLICATION_STATUS;
  const sorted = [...pubs].sort((a, b) => order.indexOf(str(b.data.status)) - order.indexOf(str(a.data.status)) || str(b.data.publicationDate).localeCompare(str(a.data.publicationDate)));
  const exportList = async (kind: 'pdf' | 'csv') => {
    const rows = pubs.filter((p) => !p.isDemo);
    try {
      if (kind === 'pdf') await saveFile('Publications.pdf', await toPDF(buildReport({ title: 'Publications', sections: ['publications'], records: rows, settings })), 'application/pdf');
      else await saveFile('publications.csv', recordsToCSV(rows, fields, await db.tags.toArray()), 'text/csv');
      await logHistory('exported', `Publications list (${kind.toUpperCase()})`);
    } catch (e) {
      toast((e as Error).message, { tone: 'danger' });
    }
  };
  if (!pubs.length)
    return (
      <Empty title="No publications yet" action={<Button variant="primary" onClick={() => openEditor({ type: 'publication', quick: true })}>Add a publication</Button>}>
        An entry is only marked Published once it has a publication date and a DOI, PMID or link.
      </Empty>
    );
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" icon={<Download size={16} />} onClick={() => void exportList('pdf')}>
          PDF list
        </Button>
        <Button size="sm" icon={<Download size={16} />} onClick={() => void exportList('csv')}>
          Spreadsheet
        </Button>
      </div>
      <RecordList
        records={sorted}
        renderExtra={(r) => (
          <Pill tone={r.data.status === 'Published' ? 'ok' : r.data.status === 'Rejected' ? 'danger' : r.data.status === 'Accepted' ? 'accent' : 'neutral'}>{str(r.data.status)}</Pill>
        )}
      />
    </div>
  );
}
