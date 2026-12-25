import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { PersonStanding, Plus, Trash2, X } from 'lucide-react';
import { db } from '@/db/db';
import { findOrCreateTag } from '@/db/repo';
import type { FieldDef } from '@/domain/modules';
import type { FieldMeta, FieldValue, RecordType, TaxonomyKind } from '@/domain/types';
import { cx, localISODate, normalise, str } from '@/lib/util';
import { BodyMap } from '@/features/cases/BodyMap';
import { Combo } from './Combo';
import { Button, Field, IconButton, Input, Pill, Select, Textarea } from './ui';

export function useTaxonomyLabels(kind?: TaxonomyKind): string[] {
  return (
    useLiveQuery(
      async () => {
        if (!kind) return [];
        const rows = await db.taxonomy.where('kind').equals(kind).toArray();
        return rows.filter((r) => !r.archived).sort((a, b) => a.order - b.order || a.label.localeCompare(b.label)).map((r) => r.label);
      },
      [kind],
    ) ?? []
  );
}

function useSuggestions(type: RecordType, keys: string[]): Record<string, string[]> {
  return (
    useLiveQuery(
      async () => {
        if (!keys.length) return {};
        const rows = await db.records.where('type').anyOf(type === 'research' || type === 'case' ? ['case', 'research', 'clinical'] : [type]).toArray();
        const out: Record<string, string[]> = {};
        for (const k of keys) {
          const set = new Set<string>();
          for (const r of rows) {
            const v = r.data[k];
            if (typeof v === 'string' && v.trim()) set.add(v.trim());
          }
          out[k] = [...set].sort().slice(0, 50);
        }
        return out;
      },
      [type, keys.join(',')],
    ) ?? {}
  );
}

export function ConfidenceMark({ meta }: { meta?: FieldMeta }) {
  if (!meta || meta.confidence === undefined) return null;
  const low = meta.confidence < 0.75;
  const tip = [meta.note, meta.source ? `Heard: “${meta.source}”` : ''].filter(Boolean).join(' — ');
  return (
    <span title={tip} className="inline-flex">
      {low ? <Pill tone="warn">Check</Pill> : <Pill tone="accent">From note</Pill>}
    </span>
  );
}

interface Props {
  type: RecordType;
  fields: FieldDef[];
  value: Record<string, FieldValue | undefined>;
  onChange: (key: string, v: FieldValue | undefined) => void;
  errors?: string[];
  quick?: boolean;
  meta?: Record<string, FieldMeta>;
  /** Field keys to visually flag as needing an answer */
  highlight?: string[];
  idPrefix?: string;
}

export function RecordForm({ type, fields, value, onChange, errors, quick, meta, highlight = [], idPrefix }: Props) {
  const shown = quick ? fields.filter((f) => f.quick || f.required || (meta && meta[f.key])) : fields;
  const suggestKeys = useMemo(() => shown.filter((f) => f.suggest).map((f) => f.key), [shown]);
  const suggestions = useSuggestions(type, suggestKeys);
  const groups = useMemo(() => {
    const out: { name: string; fields: FieldDef[] }[] = [];
    for (const f of shown) {
      const g = f.group ?? '';
      const cur = out.find((x) => x.name === g);
      if (cur) cur.fields.push(f);
      else out.push({ name: g, fields: [f] });
    }
    return out;
  }, [shown]);

  return (
    <div className="space-y-6">
      {errors && errors.length > 0 && (
        <div role="alert" className="rounded-xl bg-danger/10 px-4 py-3 text-sm text-danger space-y-1">
          {errors.map((e) => (
            <p key={e}>{e}</p>
          ))}
        </div>
      )}
      {groups.map((g) => (
        <fieldset key={g.name || 'main'} className="space-y-4">
          {g.name && <legend className="text-xs font-semibold uppercase tracking-wide text-muted mb-1">{g.name}</legend>}
          <div className="grid gap-4 sm:grid-cols-2">
            {g.fields.map((f) => (
              <div key={f.key} className={cx((f.kind === 'longtext' || f.kind === 'repeat' || f.kind === 'log' || f.kind === 'boolean') && 'sm:col-span-2', highlight.includes(f.key) && 'rounded-lg ring-2 ring-warn/40 ring-offset-4 ring-offset-bg')}>
                <FieldInput def={f} value={value[f.key]} onChange={(v) => onChange(f.key, v)} suggestions={suggestions[f.key]} meta={meta?.[f.key]} idPrefix={idPrefix} />
              </div>
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  );
}

function FieldInput({ def, value, onChange, suggestions, meta, idPrefix = '' }: { def: FieldDef; value: FieldValue | undefined; onChange: (v: FieldValue | undefined) => void; suggestions?: string[]; meta?: FieldMeta; idPrefix?: string }) {
  const uid = useId();
  const id = `${idPrefix}${def.key}-${uid}`;
  const tax = useTaxonomyLabels(def.taxonomy);
  const options = def.taxonomy ? tax : def.options ?? [];
  const label = def.label + (def.required ? ' *' : '');
  const hint = <ConfidenceMark meta={meta} />;

  switch (def.kind) {
    case 'longtext':
      return (
        <Field label={label} htmlFor={id} help={def.help} hint={hint}>
          <Textarea id={id} value={str(value)} placeholder={def.placeholder} onChange={(e) => onChange(e.target.value)} rows={3} />
        </Field>
      );
    case 'date':
      return (
        <Field label={label} htmlFor={id} help={def.help} hint={hint}>
          <div className="flex gap-2">
            <Input id={id} type="date" value={str(value)} onChange={(e) => onChange(e.target.value || undefined)} />
            {!value && (
              <Button size="sm" variant="subtle" className="h-11" onClick={() => onChange(localISODate())}>
                Today
              </Button>
            )}
          </div>
        </Field>
      );
    case 'number':
    case 'money':
      return (
        <Field label={label} htmlFor={id} help={def.help} hint={hint}>
          <Input id={id} inputMode="decimal" type="number" step="any" value={value === undefined || value === null ? '' : String(value)} placeholder={def.placeholder} onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))} />
        </Field>
      );
    case 'url':
      return (
        <Field label={label} htmlFor={id} help={def.help} hint={hint}>
          <Input id={id} type="url" inputMode="url" value={str(value)} placeholder={def.placeholder ?? 'https://'} onChange={(e) => onChange(e.target.value)} />
        </Field>
      );
    case 'boolean':
      return (
        <label className="flex items-center gap-3 py-1 cursor-pointer">
          <input type="checkbox" className="h-5 w-5 accent-[rgb(var(--accent))]" checked={value === true} onChange={(e) => onChange(e.target.checked)} />
          <span className="text-[0.9375rem]">{def.label}</span>
          {hint}
        </label>
      );
    case 'select': {
      const v = str(value);
      const opts = v && !options.includes(v) ? [...options, v] : options;
      if (def.key === 'region') return <RegionField id={id} label={label} value={v} options={opts} hint={hint} onChange={onChange} />;
      return (
        <Field label={label} htmlFor={id} help={def.help} hint={hint}>
          <Select id={id} value={v} onChange={(e) => onChange(e.target.value || undefined)}>
            <option value="">{def.required ? 'Choose…' : 'Not recorded'}</option>
            {opts.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </Select>
        </Field>
      );
    }
    case 'time':
      return (
        <Field label={label} htmlFor={id} help={def.help} hint={hint}>
          <Input id={id} type="time" value={str(value)} onChange={(e) => onChange(e.target.value || undefined)} />
        </Field>
      );
    case 'combo':
      return (
        <Field label={label} htmlFor={id} help={def.help} hint={hint}>
          <Combo id={id} value={str(value)} options={[...new Set([...options, ...(suggestions ?? [])])]} placeholder={def.placeholder ?? 'Choose or type'} onChange={onChange} />
        </Field>
      );
    case 'repeat':
      return <RepeatField def={def} value={Array.isArray(value) ? (value as Record<string, unknown>[]) : []} onChange={onChange} />;
    case 'log':
      return <LogField def={def} value={Array.isArray(value) ? (value as Record<string, unknown>[]) : []} onChange={onChange} />;
    default:
      return (
        <Field label={label} htmlFor={id} help={def.help} hint={hint}>
          {suggestions?.length ? (
            <Combo id={id} value={str(value)} options={suggestions} placeholder={def.placeholder} onChange={onChange} />
          ) : (
            <Input id={id} value={str(value)} placeholder={def.placeholder} autoComplete="off" onChange={(e) => onChange(e.target.value)} />
          )}
        </Field>
      );
  }
}

/** A list, or a tap on the skeleton */
function RegionField({ id, label, value, options, hint, onChange }: { id: string; label: string; value: string; options: string[]; hint: ReactNode; onChange: (v: FieldValue | undefined) => void }) {
  const [map, setMap] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (map) body.current?.scrollIntoView({ block: 'center' });
  }, [map]);
  return (
    <Field label={label} htmlFor={id} hint={hint}>
      <div className="flex gap-2">
        <Select id={id} value={value} onChange={(e) => onChange(e.target.value || undefined)}>
          <option value="">Not recorded</option>
          {options.map((o) => <option key={o}>{o}</option>)}
        </Select>
        <Button className="shrink-0" aria-expanded={map} icon={<PersonStanding size={19} />} onClick={() => setMap((m) => !m)}>{map ? 'Close' : 'Body'}</Button>
      </div>
      {map && (
        <div ref={body} className="anim-in mt-2 rounded-2xl border border-line bg-bg p-3">
          <p className="mb-2 text-center text-sm text-muted">Tap the part you operated on.</p>
          <BodyMap counts={{}} selected={value} picker onPick={(r) => (onChange(r), setMap(false))} />
        </div>
      )}
    </Field>
  );
}

function RepeatField({ def, value, onChange }: { def: FieldDef; value: Record<string, unknown>[]; onChange: (v: FieldValue | undefined) => void }) {
  const subs = def.subfields ?? [];
  const set = (i: number, k: string, v: unknown) => onChange(value.map((row, j) => (j === i ? { ...row, [k]: v } : row)) as FieldValue);
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">{def.label}</p>
      {value.length === 0 && <p className="text-sm text-muted">None yet.</p>}
      {value.map((row, i) => (
        <div key={i} className="rounded-xl border border-line p-3 grid gap-2 sm:grid-cols-[repeat(4,minmax(0,1fr))_auto] items-end">
          {subs.map((s) => (
            <label key={s.key} className="text-xs text-muted space-y-1">
              <span>{s.label}</span>
              <Input
                type={s.kind === 'date' ? 'date' : s.kind === 'number' ? 'number' : 'text'}
                value={str(row[s.key])}
                placeholder={s.placeholder}
                onChange={(e) => set(i, s.key, s.kind === 'number' ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value)}
              />
            </label>
          ))}
          <IconButton label={`Remove ${def.label} ${i + 1}`} onClick={() => onChange(value.filter((_, j) => j !== i) as FieldValue)}>
            <Trash2 size={18} strokeWidth={1.75} />
          </IconButton>
        </div>
      ))}
      <Button size="sm" variant="subtle" icon={<Plus size={16} />} onClick={() => onChange([...value, { label: value.length ? `Re-audit ${value.length}` : 'Baseline' }] as FieldValue)}>
        Add {def.label.toLowerCase().replace(/s$/, '')}
      </Button>
    </div>
  );
}

function LogField({ def, value, onChange }: { def: FieldDef; value: Record<string, unknown>[]; onChange: (v: FieldValue | undefined) => void }) {
  const [text, setText] = useState('');
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">{def.label}</p>
      <ul className="space-y-1.5">
        {value.map((e, i) => (
          <li key={i} className="flex gap-3 text-sm items-start">
            <span className="text-muted w-24 shrink-0 tabular-nums">{str(e.date) || '—'}</span>
            <span className="flex-1">{str(e.text)}</span>
            <button type="button" aria-label="Remove entry" className="text-muted hover:text-danger p-1" onClick={() => onChange(value.filter((_, j) => j !== i) as FieldValue)}>
              <X size={16} />
            </button>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <Input value={text} placeholder="Add an update…" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => {
          if (e.key === 'Enter' && text.trim()) {
            e.preventDefault();
            onChange([...value, { date: localISODate(), text: text.trim() }] as FieldValue);
            setText('');
          }
        }} />
        <Button size="sm" className="h-11" disabled={!text.trim()} onClick={() => {
          onChange([...value, { date: localISODate(), text: text.trim() }] as FieldValue);
          setText('');
        }}>
          Add
        </Button>
      </div>
    </div>
  );
}

/* ---------------- tags ---------------- */

const TAG_TONE: Record<string, string> = {
  slate: 'bg-raised text-ink',
  teal: 'bg-teal-500/12 text-teal-700 dark:text-teal-300',
  blue: 'bg-blue-500/12 text-blue-700 dark:text-blue-300',
  violet: 'bg-violet-500/12 text-violet-700 dark:text-violet-300',
  rose: 'bg-rose-500/12 text-rose-700 dark:text-rose-300',
  amber: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  green: 'bg-green-500/12 text-green-700 dark:text-green-300',
};

export function TagChip({ label, color, onRemove }: { label: string; color?: string; onRemove?: () => void }) {
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium', TAG_TONE[color ?? 'slate'] ?? TAG_TONE.slate)}>
      #{label}
      {onRemove && (
        <button type="button" aria-label={`Remove tag ${label}`} onClick={onRemove} className="-mr-1 p-0.5 opacity-70 hover:opacity-100">
          <X size={12} />
        </button>
      )}
    </span>
  );
}

export function TagInput({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const tags = useLiveQuery(() => db.tags.toArray(), []) ?? [];
  const [text, setText] = useState('');
  const id = useId();
  const byId = new Map(tags.map((t) => [t.id, t]));
  const q = normalise(text);
  const sugg = q ? tags.filter((t) => !value.includes(t.id) && (normalise(t.label).includes(q) || t.aliases.some((a) => normalise(a).includes(q)))).slice(0, 6) : [];
  const add = async (label: string) => {
    if (!label.trim()) return;
    const t = await findOrCreateTag(label);
    if (!value.includes(t.id)) onChange([...value, t.id]);
    setText('');
  };
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="text-sm font-medium">
        Tags
      </label>
      <div className="flex flex-wrap gap-1.5">
        {value.map((tid) => {
          const t = byId.get(tid);
          return t ? <TagChip key={tid} label={t.label} color={t.color} onRemove={() => onChange(value.filter((x) => x !== tid))} /> : null;
        })}
      </div>
      <Input
        id={id}
        value={text}
        placeholder="Add a tag and press Enter"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault();
            void add(text);
          }
        }}
      />
      {sugg.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {sugg.map((t) => (
            <button key={t.id} type="button" className="rounded-md border border-line px-2 py-1 text-xs hover:bg-raised" onClick={() => {
              onChange([...value, t.id]);
              setText('');
            }}>
              #{t.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
