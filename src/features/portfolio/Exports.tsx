import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Download } from 'lucide-react';
import { useApp } from '@/app/state';
import { db } from '@/db/db';
import { logHistory } from '@/db/repo';
import { useFieldDefs } from '@/components/RecordEditor';
import { Button, Select, Spinner, Toggle } from '@/components/ui';
import { MODULES } from '@/domain/modules';
import type { RecordType } from '@/domain/types';
import { cx, str } from '@/lib/util';
import { recordsToCSV } from '@/services/export/csv';
import { toPDF } from '@/services/export/doc';
import { buildReport, buildReportHTML, LOGBOOK_FORMATS, PRESETS, SECTION_LABELS, type ReportSection } from '@/services/export/report';
import { iscpCode, roleStep } from '@/services/journey';
import { saveFile } from '@/services/platform/host';

const CAREER_CSV: RecordType[] = ['requirement', 'application', 'offer'];

const CSV_TYPES: RecordType[] = ['case', 'followup', 'research', 'publication', 'audit', 'cpd', 'teaching', 'clinical', 'document', 'achievement', 'task', 'plan', 'technique'];

/** CVs and spreadsheets. In Career it can also be addressed to a country and use another country’s logbook columns. */
export function Exports({ career }: { career?: boolean }) {
  const { settings, toast, updateSettings } = useApp();
  const records = useLiveQuery(() => db.records.filter((r) => !r.deletedAt).toArray(), []) ?? [];
  const uncoded = records.filter((c) => c.type === 'case' && (roleStep(c.data.role) ?? 0) >= 2 && !iscpCode(c)).length;
  const pathways = records.filter((r) => r.type === 'pathway');
  const [preset, setPreset] = useState('master');
  const [sections, setSections] = useState<ReportSection[]>(PRESETS[0].sections);
  const [country, setCountry] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [includeDemo, setIncludeDemo] = useState(false);
  const [csvType, setCsvType] = useState<RecordType>(career ? 'application' : 'case');
  const used = career ? settings : { ...settings, logbookFormat: 'own' as const };
  const csvFields = useFieldDefs(csvType);
  const title = useMemo(() => (country && preset === 'master' ? `Curriculum vitae` : PRESETS.find((p) => p.id === preset)?.label ?? 'Portfolio'), [preset, country]);

  const input = () => ({ title, sections: (Object.keys(SECTION_LABELS) as ReportSection[]).filter((x) => sections.includes(x)), records, settings: used, country: country || undefined, from: from || undefined, to: to || undefined, includeDemo });
  const [busy, setBusy] = useState(false);
  const download = async (kind: 'pdf' | 'html') => {
    setBusy(true);
    try {
      const name = [settings.profile.fullName, title, country].filter(Boolean).join(' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim() || 'Portfolio';
      if (kind === 'pdf') await saveFile(`${name}.pdf`, await toPDF(buildReport(input())), 'application/pdf');
      else await saveFile(`${name}.html`, buildReportHTML(input()), 'text/html');
      await logHistory('exported', `${title}${country ? ` for ${country}` : ''}`);
    } catch (e) {
      toast((e as Error).message, { tone: 'danger' });
    }
    setBusy(false);
  };

  return (
    <div className="space-y-10">
      <section className="space-y-5">
        <div>
          <h2 className="text-lg font-semibold">CV and portfolio documents</h2>
          <p className="text-sm text-muted">Choose a document and the sections to include.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1.5 text-sm">
            <span className="font-medium">Document</span>
            <Select
              value={preset}
              onChange={(e) => {
                setPreset(e.target.value);
                setSections(PRESETS.find((p) => p.id === e.target.value)?.sections ?? []);
              }}
            >
              {PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </Select>
          </label>
          {career && (
          <label className="space-y-1.5 text-sm">
            <span className="font-medium">Prepared for (optional)</span>
            <Select value={country} onChange={(e) => setCountry(e.target.value)}>
              <option value="">General</option>
              {[...new Set([...pathways.map((p) => str(p.data.country)), ...settings.profile.destinations])].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </label>
          )}
          <label className="space-y-1.5 text-sm">
            <span className="font-medium">From</span>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-11 w-full rounded-lg border border-line bg-surface px-3" />
          </label>
          <label className="space-y-1.5 text-sm">
            <span className="font-medium">To</span>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-11 w-full rounded-lg border border-line bg-surface px-3" />
          </label>
        </div>
        {career && (
          <fieldset className="space-y-2">
            <legend className="mb-1 text-sm font-medium">Logbook columns</legend>
            {LOGBOOK_FORMATS.map((f) => (
              <label key={f.id} className={cx('flex cursor-pointer gap-3 rounded-xl border p-3', settings.logbookFormat === f.id ? 'border-accent bg-accent/8' : 'border-line')}>
                <input type="radio" name="lf" className="mt-1 h-5 w-5 accent-[rgb(var(--accent))]" checked={settings.logbookFormat === f.id} onChange={() => void updateSettings({ logbookFormat: f.id })} />
                <span><span className="font-semibold">{f.label}</span><span className="block text-sm text-muted">{f.about}</span></span>
              </label>
            ))}
            {settings.logbookFormat === 'iscp' && uncoded > 0 && <p className="rounded-xl bg-warn/10 px-3 py-2 text-sm">{uncoded} operation{uncoded === 1 ? ' does' : 's do'} not say where your trainer was, so {uncoded === 1 ? 'it has' : 'they have'} no code yet. Open {uncoded === 1 ? 'it' : 'them'} in the Case Log and fill in “Where was your trainer?”.</p>}
          </fieldset>
        )}
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Sections</legend>
          <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
            {(Object.keys(SECTION_LABELS) as ReportSection[]).map((s) => (
              <label key={s} className="flex items-center gap-3 py-1.5 text-[0.9375rem]">
                <input type="checkbox" className="h-5 w-5 accent-[rgb(var(--accent))]" checked={sections.includes(s)} onChange={(e) => setSections((x) => (e.target.checked ? [...x, s] : x.filter((y) => y !== s)))} />
                {SECTION_LABELS[s]}
              </label>
            ))}
          </div>
        </fieldset>
        {records.some((r) => r.isDemo) && <Toggle checked={includeDemo} onChange={setIncludeDemo} label="Include demo entries" description="Off by default. Demo entries are not real records." />}
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" icon={busy ? <Spinner /> : <Download size={18} />} onClick={() => void download('pdf')} disabled={!sections.length || busy}>Download PDF</Button>
          <Button onClick={() => void download('html')} disabled={!sections.length || busy}>Web page</Button>
        </div>
      </section>

      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold">Spreadsheets</h2>
          <p className="text-sm text-muted">CSV opens in Excel, Numbers and Google Sheets. Demo entries are excluded.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Select aria-label="Records to export" value={csvType} onChange={(e) => setCsvType(e.target.value as RecordType)} className="w-64">
            {(career ? CAREER_CSV : CSV_TYPES).map((t) => (
              <option key={t} value={t}>
                {MODULES[t].plural}
              </option>
            ))}
          </Select>
          <Button
            icon={<Download size={18} />}
            onClick={async () => {
              const rows = records.filter((r) => r.type === csvType && !r.isDemo);
              try {
                await saveFile(`${MODULES[csvType].plural.toLowerCase().replace(/\W+/g, '-')}.csv`, recordsToCSV(rows, csvFields, await db.tags.toArray()), 'text/csv');
                await logHistory('exported', `${MODULES[csvType].plural} CSV (${rows.length})`);
              } catch (e) {
                toast((e as Error).message, { tone: 'danger' });
              }
            }}
          >
            Download CSV
          </Button>
        </div>
        <p className="text-sm text-muted">For a complete copy of everything, including audio and attachments, use the Backup screen.</p>
      </section>
    </div>
  );
}


