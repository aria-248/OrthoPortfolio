import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { AlertCircle, Check, CircleDashed, Plus } from 'lucide-react';
import { useApp } from '@/app/state';
import { db } from '@/db/db';
import { useFieldDefs } from '@/components/RecordEditor';
import { RecordForm } from '@/components/RecordForm';
import { Button, Pill, Select } from '@/components/ui';
import { MODULES, recordTitle } from '@/domain/modules';
import type { Draft, DraftField, FieldMeta, FieldValue, RecordType } from '@/domain/types';
import { cx, formatDate, localISODate, normalise, str, uid } from '@/lib/util';
import { scanForIdentifiers } from '@/services/privacy';

const DRAFT_TYPES: RecordType[] = ['case', 'followup', 'research', 'audit', 'cpd', 'teaching', 'clinical', 'achievement', 'plan', 'task'];

/** Re-key fields when the user changes a draft's type, keeping what still fits. */
function retype(d: Draft, type: RecordType): Draft {
  const keys = new Set(MODULES[type].fields.map((f) => f.key));
  const fields: Record<string, DraftField> = {};
  for (const [k, v] of Object.entries(d.fields)) if (keys.has(k)) fields[k] = v;
  const titleKey = MODULES[type].fields.find((f) => f.required && (f.kind === 'text' || f.kind === 'combo'))?.key;
  if (titleKey && !fields[titleKey]) {
    const t = str(d.fields.title?.value ?? d.fields.name?.value ?? d.fields.procedure?.value) || d.sourceText.replace(/[.!?]+$/, '');
    fields[titleKey] = { value: t.slice(0, 120), confidence: 0.6, source: d.sourceText };
  }
  const dateKey = MODULES[type].dateKey;
  const oldDate = Object.entries(d.fields).find(([k]) => /date|due/i.test(k))?.[1];
  if (dateKey && !fields[dateKey] && oldDate) fields[dateKey] = oldDate;
  return { ...d, type, fields, attachToId: null, hint: undefined };
}

export function draftFromSentence(sentence: string, type: RecordType, today: string): Draft {
  return retype(
    { id: uid(), type: 'custom', fields: { title: { value: sentence.replace(/[.!?]+$/, ''), confidence: 0.6, source: sentence }, date: { value: today, confidence: 0.6, note: 'Recording date' } }, sourceText: sentence, questions: [], confidence: 0.6, decision: 'accepted', extractor: 'manual' },
    type,
  );
}

export function Review({
  drafts,
  setDrafts,
  unmatched,
  recordingDate,
  failures,
}: {
  drafts: Draft[];
  setDrafts: (fn: (d: Draft[]) => Draft[]) => void;
  unmatched: string[];
  recordingDate: string;
  failures: Record<string, string[]>;
}) {
  const update = (id: string, fn: (d: Draft) => Draft) => setDrafts((all) => all.map((d) => (d.id === id ? fn(d) : d)));
  return (
    <div className="space-y-4">
      {drafts.length === 0 && (
        <div className="rounded-xl border border-dashed border-line p-6 text-center text-muted">
          Nothing was recognised as a record. Add one from a sentence below, or save the note to your Inbox.
        </div>
      )}
      {drafts.map((d, i) => (
        <DraftCard key={d.id} index={i} draft={d} onChange={(fn) => update(d.id, fn)} recordingDate={recordingDate} errors={failures[d.id]} />
      ))}
      {unmatched.length > 0 && (
        <section className="rounded-xl bg-raised/70 p-4">
          <h3 className="text-sm font-semibold">Not organised</h3>
          <p className="text-sm text-muted mb-3">These sentences stay in the note. Turn one into an entry if you want.</p>
          <ul className="space-y-3">
            {unmatched.map((s) => (
              <UnmatchedRow key={s} sentence={s} onAdd={(type) => setDrafts((all) => [...all, draftFromSentence(s, type, recordingDate)])} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function UnmatchedRow({ sentence, onAdd }: { sentence: string; onAdd: (t: RecordType) => void }) {
  const [type, setType] = useState<RecordType>('cpd');
  return (
    <li className="flex flex-col sm:flex-row sm:items-center gap-2">
      <q className="flex-1 text-sm">{sentence}</q>
      <div className="flex gap-2">
        <Select aria-label="Entry type" value={type} onChange={(e) => setType(e.target.value as RecordType)} className="h-9 w-44 text-sm">
          {DRAFT_TYPES.filter((t) => t !== 'followup').map((t) => (
            <option key={t} value={t}>
              {MODULES[t].label}
            </option>
          ))}
        </Select>
        <Button size="sm" icon={<Plus size={16} />} onClick={() => onAdd(type)}>
          Add
        </Button>
      </div>
    </li>
  );
}

function DraftCard({ draft, onChange, recordingDate, errors, index }: { draft: Draft; onChange: (fn: (d: Draft) => Draft) => void; recordingDate: string; errors?: string[]; index: number }) {
  const { settings } = useApp();
  const fields = useFieldDefs(draft.type);
  const [all, setAll] = useState(false);
  const included = draft.decision !== 'rejected';
  const values = useMemo(() => {
    const v: Record<string, FieldValue | undefined> = {};
    for (const [k, f] of Object.entries(draft.fields)) v[k] = f.value;
    return v;
  }, [draft.fields]);
  const meta = useMemo(() => {
    const m: Record<string, FieldMeta> = {};
    for (const [k, f] of Object.entries(draft.fields)) m[k] = { source: f.source, confidence: f.confidence, note: f.note };
    return m;
  }, [draft.fields]);
  const missing = fields.filter((f) => f.required && (values[f.key] === undefined || values[f.key] === '')).map((f) => f.key);
  const roleMissing = draft.type === 'case' && !values.role;
  const privacy = useMemo(() => scanForIdentifiers(Object.values(values).filter((v) => typeof v === 'string').join(' ')), [values]);

  const set = (k: string, v: FieldValue | undefined) =>
    onChange((d) => {
      const prev = d.fields[k];
      const next = { ...d.fields };
      if (v === undefined || v === '') delete next[k];
      else next[k] = { value: v, confidence: 1, source: prev?.source, note: 'Confirmed by you' };
      return { ...d, fields: next };
    });

  const dateKey = MODULES[draft.type].dateKey;

  return (
    <article className={cx('rounded-2xl border bg-surface transition-opacity', included ? 'border-line' : 'border-dashed border-line opacity-60')} aria-label={`Suggested ${MODULES[draft.type].label}`}>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-4 py-3">
        <button
          type="button"
          role="checkbox"
          aria-checked={included}
          aria-label={included ? 'Included — tap to skip' : 'Skipped — tap to include'}
          onClick={() => onChange((d) => ({ ...d, decision: included ? 'rejected' : 'accepted' }))}
          className={cx('flex h-7 w-7 items-center justify-center rounded-md border-2', included ? 'bg-accent border-accent text-accent-ink' : 'border-line')}
        >
          {included && <Check size={16} strokeWidth={3} />}
        </button>
        <Select aria-label={`Type of entry ${index + 1}`} value={draft.type} onChange={(e) => onChange((d) => retype(d, e.target.value as RecordType))} className="!h-9 !w-auto max-w-[12rem] text-sm font-medium">
          {DRAFT_TYPES.map((t) => (
            <option key={t} value={t}>
              {MODULES[t].label}
            </option>
          ))}
        </Select>
        {draft.hint && <span className="text-sm text-muted">{draft.hint}</span>}
        <span className="ml-auto">
          {missing.length || roleMissing || draft.questions.length ? (
            <Pill tone="warn">
              <CircleDashed size={12} /> Needs a check
            </Pill>
          ) : (
            <Pill tone="ok">
              <Check size={12} /> Looks complete
            </Pill>
          )}
        </span>
      </header>
      {included && (
        <div className="space-y-4 px-4 py-4">
          <blockquote className="border-l-2 border-accent/50 pl-3 text-sm text-muted italic">“{draft.sourceText}”</blockquote>

          {(draft.questions.length > 0 || (dateKey && !values[dateKey])) && (
            <ul className="space-y-2">
              {draft.questions.map((q) => (
                <li key={q} className="flex flex-wrap items-center gap-2 text-sm">
                  <AlertCircle size={16} className="text-warn shrink-0" />
                  <span className="flex-1">{q}</span>
                  {/date|when/i.test(q) && dateKey && !values[dateKey] && (
                    <Button size="sm" variant="subtle" onClick={() => set(dateKey, recordingDate)}>
                      Use {formatDate(recordingDate, settings.dateFormat)}
                    </Button>
                  )}
                  {/direct or indirect/i.test(q) && (
                    <>
                      <Button size="sm" variant="subtle" onClick={() => onChange((d) => ({ ...d, fields: { ...d.fields, role: { value: 'Primary surgeon under direct supervision', confidence: 1, source: d.fields.role?.source }, supervision: { value: 'Direct supervision', confidence: 1 } }, questions: d.questions.filter((x) => x !== q) }))}>
                        Direct
                      </Button>
                      <Button size="sm" variant="subtle" onClick={() => onChange((d) => ({ ...d, fields: { ...d.fields, role: { value: 'Primary surgeon under indirect supervision', confidence: 1, source: d.fields.role?.source }, supervision: { value: 'Indirect supervision', confidence: 1 } }, questions: d.questions.filter((x) => x !== q) }))}>
                        Indirect
                      </Button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}

          {draft.type === 'research' && <ProjectPicker draft={draft} onChange={onChange} />}
          {draft.type === 'followup' && <CasePicker draft={draft} onChange={onChange} />}

          {!(draft.type === 'research' && draft.attachToId) && (
            <RecordForm type={draft.type} fields={fields} value={values} onChange={set} quick={!all} meta={meta} highlight={[...missing, ...(roleMissing ? ['role'] : [])]} idPrefix={`d${index}-`} />
          )}
          {!(draft.type === 'research' && draft.attachToId) && (
            <button type="button" className="text-sm text-accent hover:underline" onClick={() => setAll((a) => !a)}>
              {all ? 'Fewer fields' : 'All fields'}
            </button>
          )}

          {privacy.length > 0 && (
            <p className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
              Possible patient identifier: {privacy.map((p) => `“${p.match}”`).join(', ')}. Please remove it.
            </p>
          )}
          {errors && errors.length > 0 && (
            <div role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
              {errors.map((e) => (
                <p key={e}>{e}</p>
              ))}
            </div>
          )}
        </div>
      )}
    </article>
  );
}

function ProjectPicker({ draft, onChange }: { draft: Draft; onChange: (fn: (d: Draft) => Draft) => void }) {
  const projects = useLiveQuery(() => db.records.where('type').equals('research').filter((r) => !r.deletedAt).toArray(), []) ?? [];
  const words = normalise(str(draft.fields.title?.value) + ' ' + draft.sourceText)
    .split(' ')
    .filter((w) => w.length > 3);
  const suggested = projects.find((p) => {
    const t = normalise(str(p.data.title));
    return words.filter((w) => t.includes(w)).length >= 2;
  });
  if (!projects.length) return null;
  return (
    <div className="rounded-xl bg-raised/70 p-3 space-y-2">
      <label className="text-sm font-medium" htmlFor={`proj-${draft.id}`}>
        Save as
      </label>
      <Select id={`proj-${draft.id}`} value={draft.attachToId ?? ''} onChange={(e) => onChange((d) => ({ ...d, attachToId: e.target.value || null }))}>
        <option value="">A new research project</option>
        {projects.map((p) => (
          <option key={p.id} value={p.id}>
            An update to “{recordTitle('research', p.data)}”
          </option>
        ))}
      </Select>
      {suggested && !draft.attachToId && (
        <button type="button" className="text-sm text-accent hover:underline" onClick={() => onChange((d) => ({ ...d, attachToId: suggested.id }))}>
          Looks related to “{recordTitle('research', suggested.data)}” — add it there
        </button>
      )}
      {draft.attachToId && <p className="text-sm text-muted">This will be added to the project's activity log.</p>}
    </div>
  );
}

function CasePicker({ draft, onChange }: { draft: Draft; onChange: (fn: (d: Draft) => Draft) => void }) {
  const { settings } = useApp();
  const cases = useLiveQuery(() => db.records.where('type').equals('case').filter((r) => !r.deletedAt).toArray(), []) ?? [];
  const proc = normalise(draft.hint?.replace('Follow-up · ', '') ?? '');
  const sorted = [...cases].sort((a, b) => {
    const pa = proc && normalise(str(a.data.procedure)) === proc ? 1 : 0;
    const pb = proc && normalise(str(b.data.procedure)) === proc ? 1 : 0;
    return pb - pa || str(b.data.date).localeCompare(str(a.data.date));
  });
  return (
    <div className="rounded-xl bg-raised/70 p-3 space-y-2">
      <label className="text-sm font-medium" htmlFor={`case-${draft.id}`}>
        Which case is this a follow-up for? *
      </label>
      <Select id={`case-${draft.id}`} value={draft.attachToId ?? ''} onChange={(e) => onChange((d) => ({ ...d, attachToId: e.target.value || null }))}>
        <option value="">Choose a case…</option>
        {sorted.slice(0, 80).map((c) => (
          <option key={c.id} value={c.id}>
            {formatDate(str(c.data.date), settings.dateFormat)} · {recordTitle('case', c.data)}
            {c.data.diagnosis ? ` · ${str(c.data.diagnosis)}` : ''}
          </option>
        ))}
      </Select>
      {!cases.length && <p className="text-sm text-muted">No cases yet — change this entry's type, or add the case first.</p>}
    </div>
  );
}

export const todayISO = () => localISODate();
