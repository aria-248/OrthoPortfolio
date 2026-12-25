import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowDown, ArrowUp, Bell, CalendarPlus, Plus, RotateCcw, ShieldAlert, Trash2, Upload } from 'lucide-react';
import { useApp } from '@/app/state';
import { db, storageErrorMessage } from '@/db/db';
import { deleteTag, deleteVocabulary, findOrCreateTag, mergeTags, purgeRecord, removeDemoData, restoreRecord, TAG_COLORS } from '@/db/repo';
import { TagChip } from '@/components/RecordForm';
import { Button, ConfirmDialog, Empty, Field, Input, Notice, PageHeader, Pill, Select, Tabs, Toggle } from '@/components/ui';
import { CUSTOM_FIELD_KINDS, EXTENSIBLE_TYPES, MODULES, recordTitle, type FieldDef, type FieldKind } from '@/domain/modules';
import { LANGUAGES } from '@/domain/settings';
import type { RecordType, TaxonomyKind } from '@/domain/types';
import { cx, formatBytes, formatDate, formatTime, normalise, nowISO, uid } from '@/lib/util';
import { Avatar } from './Avatar';
import { HomeSettings } from './HomeLayout';
import { LookSettings, Row } from './Look';
import { dailyReminderICS } from '@/services/calendar';
import { loadDemoData } from '@/services/demo';
import { applyVocabulary } from '@/services/extraction/vocabulary';
import { notificationsSupported, requestNotificationPermission } from '@/services/notifications/reminders';
import { capability, saveFile } from '@/services/platform/host';
import { PROVIDERS, type Availability } from '@/services/transcription/providers';
import { loadWhisperModel, removeWhisperModel, saveWhisperModel } from '@/services/transcription/whisper';

const TABS = [
  ['profile', 'Profile'],
  ['look', 'Look'],
  ['home', 'Today screen'],
  ['voice', 'Voice'],
  ['vocabulary', 'Vocabulary'],
  ['lists', 'Lists'],
  ['tags', 'Tags'],
  ['custom', 'Custom fields'],
  ['reminders', 'Reminders'],
  ['data', 'Trash and data'],
  ['privacy', 'Privacy'],
] as const;
type TabId = (typeof TABS)[number][0];

export default function Settings({ tab }: { tab?: string }) {
  const { navigate } = useApp();
  const current = (TABS.find(([id]) => id === tab)?.[0] ?? 'profile') as TabId;
  return (
    <div>
      <PageHeader title="Settings" />
      <Tabs label="Settings section" value={current} onChange={(v) => navigate(`settings-${v}`)} tabs={TABS.map(([value, label]) => ({ value, label }))} />
      <div className="max-w-3xl">
        {current === 'profile' && <ProfileSettings />}
        {current === 'look' && <LookSettings />}
        {current === 'home' && <HomeSettings />}
        {current === 'voice' && <VoiceSettings />}
        {current === 'vocabulary' && <VocabularySettings />}
        {current === 'lists' && <ListSettings />}
        {current === 'tags' && <TagSettings />}
        {current === 'custom' && <CustomSettings />}
        {current === 'reminders' && <ReminderSettingsView />}
        {current === 'data' && <DataSettings />}
        {current === 'privacy' && <PrivacySettings />}
      </div>
    </div>
  );
}

/* ---------------- profile ---------------- */

function ProfileSettings() {
  const { settings, updateSettings, toast } = useApp();
  const [p, setP] = useState(settings.profile);
  const fields: [keyof typeof p, string][] = [
    ['fullName', 'Full name'],
    ['callMe', 'What should the app call you?'],
    ['title', 'Professional title'],
    ['qualifications', 'Qualifications'],
    ['institution', 'Current hospital or institution'],
    ['position', 'Current position'],
    ['countryOfPractice', 'Country of practice'],
    ['yearsExperience', 'Years of experience'],
  ];
  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        void updateSettings({ profile: { ...p, destinations: settings.profile.destinations } }).then(() => toast('Profile saved'));
      }}
    >
      <Avatar />
      <div className="grid gap-4 sm:grid-cols-2">
        {fields.map(([k, label]) => (
          <Field key={k} label={label} htmlFor={`pf-${k}`}>
            <Input id={`pf-${k}`} value={String(p[k] ?? '')} onChange={(e) => setP({ ...p, [k]: e.target.value })} />
          </Field>
        ))}
      </div>
      <Button variant="primary" type="submit">
        Save profile
      </Button>
    </form>
  );
}

/* ---------------- voice ---------------- */

function VoiceSettings() {
  const { settings: s, updateSettings, toast } = useApp();
  const [avail, setAvail] = useState<Record<string, Availability>>({});
  const [endpoint, setEndpoint] = useState(s.transcription.externalEndpoint);
  const model = useLiveQuery(() => loadWhisperModel(false), []);
  const [hasSample, setHasSample] = useState<boolean | null>(null);
  const [askCloud, setAskCloud] = useState(false);

  useEffect(() => {
    void Promise.all(PROVIDERS.map(async (p) => [p.id, await p.availability(s)] as const)).then((r) => setAvail(Object.fromEntries(r)));
    void capability('sample', 6000).then((x) => setHasSample(!!x));
  }, [s, model]);

  return (
    <div className="space-y-8">
      <Row label="Dictation language">
        <Select aria-label="Dictation language" value={s.transcription.language} onChange={(e) => void updateSettings({ transcription: { ...s.transcription, language: e.target.value } })} className="max-w-xs">
          {LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>
              {l.label}
            </option>
          ))}
        </Select>
      </Row>

      <section className="space-y-3">
        <h2 className="font-semibold">Transcription engine</h2>
        <p className="text-sm text-muted">“Automatic” prefers an on-device engine, then a remote one you have allowed, otherwise you type while listening back. Your choice is shown every time you record.</p>
        <div className="space-y-2" role="radiogroup" aria-label="Transcription engine">
          {[{ id: 'auto', label: 'Automatic', location: 'local' as const, description: 'Best available engine you have allowed.' }, ...PROVIDERS].map((p) => {
            const a = p.id === 'auto' ? { ok: true } : avail[p.id];
            const consent = s.consents[p.id];
            return (
              <label key={p.id} className={cx('flex cursor-pointer gap-3 rounded-xl border p-4', s.transcription.providerId === p.id ? 'border-accent bg-accent/5' : 'border-line')}>
                <input type="radio" name="tp" className="mt-1 h-4 w-4 accent-[rgb(var(--accent))]" checked={s.transcription.providerId === p.id} onChange={() => void updateSettings({ transcription: { ...s.transcription, providerId: p.id } })} />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{p.label}</span>
                    {p.id !== 'auto' && <Pill tone={p.location === 'local' ? 'ok' : 'warn'}>{p.location === 'local' ? 'On this device' : 'Remote'}</Pill>}
                    {a && !a.ok && <Pill>Unavailable</Pill>}
                    {consent && (
                      <Pill tone="accent">
                        Allowed {formatDate(consent, s.dateFormat)}
                      </Pill>
                    )}
                  </span>
                  <span className="mt-1 block text-sm text-muted">{p.description}</span>
                  {a && !a.ok && a.reason && <span className="mt-1 block text-sm text-muted">{a.reason}</span>}
                  {consent && (
                    <button
                      type="button"
                      className="mt-2 text-sm text-danger hover:underline"
                      onClick={(e) => {
                        e.preventDefault();
                        const c = { ...s.consents };
                        delete c[p.id];
                        void updateSettings({ consents: c }).then(() => toast('Permission withdrawn'));
                      }}
                    >
                      Withdraw permission
                    </button>
                  )}
                  {!consent && p.id !== 'auto' && 'location' in p && p.location === 'remote' && a?.ok && (
                    <button
                      type="button"
                      className="mt-2 text-sm text-accent hover:underline"
                      onClick={(e) => {
                        e.preventDefault();
                        void updateSettings({ consents: { ...s.consents, [p.id]: nowISO() } }).then(() => toast(`${p.label} allowed. Avoid saying patient identifiers.`));
                      }}
                    >
                      Allow (sends your spoken words to this service)
                    </button>
                  )}
                </span>
              </label>
            );
          })}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">Whisper on this device</h2>
        <p className="text-sm text-muted">Optional and experimental. Needs the Whisper.cpp WebAssembly engine installed with the app and a model file you download yourself (for example ggml-base.en.bin, ~140 MB). The model is kept in this browser only.</p>
        {model ? (
          <div className="flex items-center gap-3 text-sm">
            <span>
              {model.name} · {formatBytes(model.size)}
            </span>
            <Button size="sm" variant="danger" onClick={() => void removeWhisperModel().then(() => toast('Model removed'))}>
              Remove
            </Button>
          </div>
        ) : (
          <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-line px-3 text-sm hover:bg-raised">
            <Upload size={16} /> Choose model file
            <input type="file" accept=".bin" className="sr-only" onChange={(e) => e.target.files?.[0] && void saveWhisperModel(e.target.files[0]).then(() => toast('Model saved on this device')).catch((err) => toast(storageErrorMessage(err), { tone: 'danger' }))} />
          </label>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">Your transcription server</h2>
        <p className="text-sm text-muted">Optional. The app posts the recording to this address and expects {'{ "text": "…" }'} back. Keep API keys on that server — never in this app.</p>
        <div className="flex gap-2">
          <Input aria-label="Transcription server address" value={endpoint} onChange={(e) => setEndpoint(e.target.value)} placeholder="https://your-server.example/transcribe" />
          <Button onClick={() => void updateSettings({ transcription: { ...s.transcription, externalEndpoint: endpoint.trim() } }).then(() => toast('Saved'))}>Save</Button>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">Organising notes</h2>
        <div className="space-y-2" role="radiogroup" aria-label="Organising engine">
          <label className={cx('flex cursor-pointer gap-3 rounded-xl border p-4', s.extraction.providerId === 'rules' ? 'border-accent bg-accent/5' : 'border-line')}>
            <input type="radio" name="xp" className="mt-1 h-4 w-4" checked={s.extraction.providerId === 'rules'} onChange={() => void updateSettings({ extraction: { providerId: 'rules' } })} />
            <span>
              <span className="font-medium">On-device rules</span> <Pill tone="ok">On this device</Pill>
              <span className="block text-sm text-muted">Fast and private. Uses your procedure list and vocabulary. Unclear details are left blank for you.</span>
            </span>
          </label>
          <label className={cx('flex gap-3 rounded-xl border p-4', hasSample ? 'cursor-pointer' : 'opacity-60', s.extraction.providerId === 'claude' ? 'border-accent bg-accent/5' : 'border-line')}>
            <input type="radio" name="xp" className="mt-1 h-4 w-4" disabled={!hasSample} checked={s.extraction.providerId === 'claude'} onChange={() => (s.consents['claude-extraction'] ? void updateSettings({ extraction: { providerId: 'claude' } }) : setAskCloud(true))} />
            <span>
              <span className="font-medium">Claude (cloud)</span> <Pill tone="warn">Remote</Pill>
              <span className="block text-sm text-muted">Sends the note's text (never audio) to Claude for structuring. Its suggestions are checked against your words; anything unsupported is dropped. {hasSample === false && 'Only available when the app is opened as a Claude artifact.'}</span>
            </span>
          </label>
        </div>
      </section>
      <ConfirmDialog
        open={askCloud}
        title="Send note text to Claude?"
        confirmLabel="Allow"
        onCancel={() => setAskCloud(false)}
        onConfirm={() => {
          setAskCloud(false);
          void updateSettings({ extraction: { providerId: 'claude' }, consents: { ...s.consents, 'claude-extraction': nowISO() } });
        }}
        body={
          <span className="block space-y-2 text-ink">
            <span className="block">When you tap Organise, the transcript text is sent to Claude to suggest entries. Audio is never sent.</span>
            <span className="block rounded-lg bg-warn/10 px-3 py-2">Do not include patient names, hospital numbers or other identifiers in notes.</span>
            <span className="block text-muted">You can switch back to on-device rules at any time.</span>
          </span>
        }
      />
    </div>
  );
}

/* ---------------- vocabulary ---------------- */

function VocabularySettings() {
  const { toast } = useApp();
  const vocab = useLiveQuery(() => db.vocabulary.orderBy('term').toArray(), []) ?? [];
  const [term, setTerm] = useState('');
  const [variants, setVariants] = useState('');
  const [test, setTest] = useState('did a p f n a and an oriff of the ankle');
  const preview = useMemo(() => applyVocabulary(test, vocab), [test, vocab]);
  return (
    <div className="space-y-8">
      <p className="text-sm text-muted">Preferred spellings and the mis-heard forms to correct. Corrections are shown after every transcript and can be undone. Abbreviations are never expanded automatically.</p>
      <form
        className="grid gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-[1fr_2fr_auto] sm:items-end"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!term.trim()) return;
          await db.vocabulary.add({ id: uid(), term: term.trim(), variants: variants.split(',').map((v) => v.trim()).filter(Boolean), ambiguous: false });
          setTerm('');
          setVariants('');
          toast('Term added');
        }}
      >
        <Field label="Preferred term" htmlFor="v-term">
          <Input id="v-term" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="e.g. PFNA" />
        </Field>
        <Field label="Heard as (comma separated)" htmlFor="v-var">
          <Input id="v-var" value={variants} onChange={(e) => setVariants(e.target.value)} placeholder="p f n a, pfn a" />
        </Field>
        <Button type="submit" variant="primary" icon={<Plus size={16} />}>
          Add
        </Button>
      </form>
      <section className="space-y-2">
        <label htmlFor="v-test" className="text-sm font-medium">
          Try it
        </label>
        <Input id="v-test" value={test} onChange={(e) => setTest(e.target.value)} />
        <p className="text-sm">
          <span className="text-muted">Becomes: </span>
          {preview.text}
        </p>
      </section>
      <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
        {vocab.map((v) => (
          <li key={v.id} className="grid gap-2 px-4 py-3 sm:grid-cols-[8rem_1fr_auto] sm:items-center">
            <Input aria-label="Term" value={v.term} onChange={(e) => void db.vocabulary.update(v.id, { term: e.target.value })} className="h-9 font-medium" />
            <Input aria-label={`Variants for ${v.term}`} defaultValue={v.variants.join(', ')} onBlur={(e) => void db.vocabulary.update(v.id, { variants: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} className="h-9" placeholder="No variants" />
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1.5 text-xs text-muted" title="Ambiguous terms keep a lower confidence and are never expanded">
                <input type="checkbox" checked={v.ambiguous} onChange={(e) => void db.vocabulary.update(v.id, { ambiguous: e.target.checked })} /> Ambiguous
              </label>
              <button type="button" aria-label={`Delete ${v.term}`} className="p-2 text-muted hover:text-danger" onClick={() => void deleteVocabulary(v.id)}>
                <Trash2 size={16} />
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------------- lists (taxonomies) ---------------- */

const KINDS: [TaxonomyKind, string][] = [
  ['procedure', 'Procedures'],
  ['subspecialty', 'Subspecialties'],
  ['role', 'Surgical roles'],
  ['supervision', 'Supervision levels'],
  ['researchStage', 'Research stages'],
  ['studyType', 'Research categories'],
  ['cpdType', 'CPD types'],
  ['teachingType', 'Teaching types'],
  ['clinicalType', 'Clinical activity types'],
  ['documentType', 'Document types'],
];
/** Edited inside Career, not here */
const CAREER_KINDS: [TaxonomyKind, string][] = [
  ['country', 'Countries'],
  ['requirementCategory', 'Requirement categories'],
  ['applicationStatus', 'Application statuses'],
];

export function ListSettings({ career }: { career?: boolean }) {
  const { toast } = useApp();
  const kinds = career ? CAREER_KINDS : KINDS;
  const [kind, setKind] = useState<TaxonomyKind>(kinds[0][0]);
  const [q, setQ] = useState('');
  const [label, setLabel] = useState('');
  const items = useLiveQuery(() => db.taxonomy.where('kind').equals(kind).toArray(), [kind]) ?? [];
  const subs = useLiveQuery(() => db.taxonomy.where('kind').equals('subspecialty').toArray(), []) ?? [];
  const sorted = [...items].sort((a, b) => Number(a.archived) - Number(b.archived) || a.order - b.order);
  const shown = q ? sorted.filter((i) => normalise(i.label + ' ' + i.aliases.join(' ')).includes(normalise(q))) : sorted;
  const move = async (id: string, dir: -1 | 1) => {
    const list = sorted.filter((i) => !i.archived);
    const idx = list.findIndex((i) => i.id === id);
    const other = list[idx + dir];
    if (!other) return;
    await db.transaction('rw', db.taxonomy, async () => {
      list.forEach((it, i) => void db.taxonomy.update(it.id, { order: i }));
      await db.taxonomy.update(id, { order: idx + dir });
      await db.taxonomy.update(other.id, { order: idx });
    });
  };
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        <Select aria-label="List" value={kind} onChange={(e) => setKind(e.target.value as TaxonomyKind)} className="max-w-xs">
          {kinds.map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </Select>
        <Input aria-label="Filter list" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter" className="max-w-xs" />
      </div>
      <form
        className="flex max-w-md gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!label.trim()) return;
          if (items.some((i) => normalise(i.label) === normalise(label))) return toast('Already in the list');
          await db.taxonomy.add({ id: uid(), kind, label: label.trim(), aliases: [], archived: false, order: items.length, system: false });
          setLabel('');
        }}
      >
        <Input aria-label="New item" value={label} onChange={(e) => setLabel(e.target.value)} placeholder={`Add to ${kinds.find(([k]) => k === kind)?.[1].toLowerCase()}`} />
        <Button type="submit" icon={<Plus size={16} />}>
          Add
        </Button>
      </form>
      <p className="text-sm text-muted">Rename freely — existing entries keep the text they were saved with. Archive to hide an option without losing history. Aliases are other names the voice parser recognises (e.g. TKA for TKR).</p>
      <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
        {shown.map((i) => (
          <li key={i.id} className={cx('grid gap-2 px-4 py-3 sm:grid-cols-[1fr_1.4fr_auto] sm:items-center', i.archived && 'opacity-55')}>
            <Input aria-label="Label" defaultValue={i.label} onBlur={(e) => e.target.value.trim() && e.target.value !== i.label && void db.taxonomy.update(i.id, { label: e.target.value.trim() })} className="h-9 font-medium" />
            <div className="flex gap-2">
              <Input aria-label={`Aliases for ${i.label}`} defaultValue={i.aliases.join(', ')} placeholder="Aliases" onBlur={(e) => void db.taxonomy.update(i.id, { aliases: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} className="h-9" />
              {kind === 'procedure' && (
                <Select aria-label={`Subspecialty for ${i.label}`} value={String(i.meta?.subspecialty ?? '')} onChange={(e) => void db.taxonomy.update(i.id, { meta: { ...(i.meta ?? {}), subspecialty: e.target.value || undefined } })} className="h-9 w-40 text-sm">
                  <option value="">Subspecialty</option>
                  {subs.map((s) => (
                    <option key={s.id}>{s.label}</option>
                  ))}
                </Select>
              )}
            </div>
            <div className="flex items-center">
              <button type="button" aria-label="Move up" className="p-2 text-muted hover:text-ink" onClick={() => void move(i.id, -1)}>
                <ArrowUp size={16} />
              </button>
              <button type="button" aria-label="Move down" className="p-2 text-muted hover:text-ink" onClick={() => void move(i.id, 1)}>
                <ArrowDown size={16} />
              </button>
              <Button size="sm" variant="ghost" onClick={() => void db.taxonomy.update(i.id, { archived: !i.archived })}>
                {i.archived ? 'Restore' : 'Archive'}
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------------- tags ---------------- */

function TagSettings() {
  const { toast } = useApp();
  const tags = useLiveQuery(() => db.tags.orderBy('label').toArray(), []) ?? [];
  const records = useLiveQuery(() => db.records.toArray(), []) ?? [];
  const [label, setLabel] = useState('');
  const [merge, setMerge] = useState<{ from: string; into: string } | null>(null);
  const [del, setDel] = useState<{ id: string; to: string } | null>(null);
  const count = (id: string) => records.filter((r) => r.tags.includes(id) && !r.deletedAt).length;
  const near = useMemo(() => {
    const pairs: [string, string][] = [];
    for (let i = 0; i < tags.length; i++)
      for (let j = i + 1; j < tags.length; j++) {
        const a = normalise(tags[i].label).replace(/s$/, '');
        const b = normalise(tags[j].label).replace(/s$/, '');
        if (a === b || (a.length > 3 && (a.includes(b) || b.includes(a)))) pairs.push([tags[i].id, tags[j].id]);
      }
    return pairs.slice(0, 5);
  }, [tags]);
  const byId = new Map(tags.map((t) => [t.id, t]));
  return (
    <div className="space-y-6">
      <form
        className="flex max-w-md gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!label.trim()) return;
          await findOrCreateTag(label);
          setLabel('');
        }}
      >
        <Input aria-label="New tag" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="New tag" />
        <Button type="submit" icon={<Plus size={16} />}>
          Add
        </Button>
      </form>
      {near.length > 0 && (
        <Notice tone="warn">
          <p className="font-medium">These look like duplicates</p>
          <ul className="mt-1 space-y-1">
            {near.map(([a, b]) => (
              <li key={a + b}>
                #{byId.get(a)?.label} and #{byId.get(b)?.label}{' '}
                <button type="button" className="text-accent hover:underline" onClick={() => setMerge({ from: b, into: a })}>
                  Merge
                </button>
              </li>
            ))}
          </ul>
        </Notice>
      )}
      {tags.length === 0 ? (
        <Empty title="No tags yet">Add tags to any entry or note, e.g. #thesis, #fellowship-application.</Empty>
      ) : (
        <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
          {tags.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-2 px-4 py-3">
              <TagChip label={t.label} color={t.color} />
              <span className="text-sm text-muted">{count(t.id)} entries</span>
              {t.aliases.length > 0 && <span className="text-xs text-muted">also: {t.aliases.join(', ')}</span>}
              <div className="ml-auto flex items-center gap-1">
                <Input aria-label={`Rename ${t.label}`} defaultValue={t.label} onBlur={(e) => e.target.value.trim() && void db.tags.update(t.id, { label: e.target.value.trim().replace(/^#/, '') })} className="h-9 w-36" />
                <Select aria-label={`Colour for ${t.label}`} value={t.color} onChange={(e) => void db.tags.update(t.id, { color: e.target.value })} className="h-9 w-28 text-sm">
                  {TAG_COLORS.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </Select>
                <Button size="sm" variant="ghost" onClick={() => setMerge({ from: t.id, into: tags.find((x) => x.id !== t.id)?.id ?? '' })} disabled={tags.length < 2}>
                  Merge
                </Button>
                <button type="button" aria-label={`Delete ${t.label}`} className="p-2 text-muted hover:text-danger" onClick={() => setDel({ id: t.id, to: '' })}>
                  <Trash2 size={16} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={!!merge}
        title={`Merge #${byId.get(merge?.from ?? '')?.label ?? ''}`}
        confirmLabel="Merge"
        onCancel={() => setMerge(null)}
        onConfirm={async () => {
          if (!merge?.into) return;
          const n = await mergeTags(merge.from, merge.into);
          setMerge(null);
          toast(`Merged — ${n} entries re-tagged`);
        }}
      >
        <label className="mt-3 block space-y-1 text-sm">
          <span>Into</span>
          <Select value={merge?.into ?? ''} onChange={(e) => setMerge((m) => (m ? { ...m, into: e.target.value } : m))}>
            {tags.filter((t) => t.id !== merge?.from).map((t) => (
              <option key={t.id} value={t.id}>
                #{t.label}
              </option>
            ))}
          </Select>
          <span className="block text-muted">The old name is kept as an alias, so voice notes still match it.</span>
        </label>
      </ConfirmDialog>
      <ConfirmDialog
        open={!!del}
        title={`Delete #${byId.get(del?.id ?? '')?.label ?? ''}?`}
        confirmLabel="Delete tag"
        danger
        onCancel={() => setDel(null)}
        onConfirm={async () => {
          if (!del) return;
          await deleteTag(del.id, del.to || undefined);
          setDel(null);
          toast('Tag deleted');
        }}
      >
        <label className="mt-3 block space-y-1 text-sm">
          <span>Move its {count(del?.id ?? '')} entries to</span>
          <Select value={del?.to ?? ''} onChange={(e) => setDel((d) => (d ? { ...d, to: e.target.value } : d))}>
            <option value="">No tag (just remove it)</option>
            {tags.filter((t) => t.id !== del?.id).map((t) => (
              <option key={t.id} value={t.id}>
                #{t.label}
              </option>
            ))}
          </Select>
        </label>
      </ConfirmDialog>
    </div>
  );
}

/* ---------------- custom fields & sections ---------------- */

function CustomSettings() {
  const { settings: s, updateSettings, toast } = useApp();
  const [type, setType] = useState<RecordType>('case');
  const [label, setLabel] = useState('');
  const [kind, setKind] = useState<FieldKind>('text');
  const [options, setOptions] = useState('');
  const [sectionName, setSectionName] = useState('');
  const [sectionId, setSectionId] = useState<string>('');
  const fields = s.customFields[type] ?? [];
  const section = s.customSections.find((x) => x.id === sectionId);

  const addField = async (target: 'type' | 'section') => {
    if (!label.trim()) return;
    const def: FieldDef = { key: `cf_${uid().slice(0, 8)}`, label: label.trim(), kind, custom: true, options: kind === 'select' ? options.split(',').map((o) => o.trim()).filter(Boolean) : undefined };
    if (target === 'type') await updateSettings({ customFields: { ...s.customFields, [type]: [...fields, def] } });
    else if (section) await updateSettings({ customSections: s.customSections.map((x) => (x.id === section.id ? { ...x, fields: [...x.fields, def] } : x)) });
    setLabel('');
    setOptions('');
    toast('Field added');
  };

  const fieldForm = (target: 'type' | 'section') => (
    <div className="grid gap-3 sm:grid-cols-[1.4fr_1fr_auto] sm:items-end">
      <Field label="Field name" htmlFor={`cf-${target}`}>
        <Input id={`cf-${target}`} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Implant used" />
      </Field>
      <Field label="Type" htmlFor={`cfk-${target}`}>
        <Select id={`cfk-${target}`} value={kind} onChange={(e) => setKind(e.target.value as FieldKind)}>
          {CUSTOM_FIELD_KINDS.map((k) => (
            <option key={k} value={k}>
              {{ text: 'Short text', longtext: 'Long text', date: 'Date', number: 'Number', select: 'Choice list', url: 'Link', boolean: 'Yes / no' }[k as string]}
            </option>
          ))}
        </Select>
      </Field>
      <Button onClick={() => void addField(target)} icon={<Plus size={16} />}>
        Add field
      </Button>
      {kind === 'select' && (
        <div className="sm:col-span-3">
          <Field label="Choices (comma separated)" htmlFor={`cfo-${target}`}>
            <Input id={`cfo-${target}`} value={options} onChange={(e) => setOptions(e.target.value)} />
          </Field>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-10">
      <section className="space-y-4">
        <h2 className="font-semibold">Extra fields on existing records</h2>
        <p className="text-sm text-muted">Custom fields appear in forms, details, search, CSV exports and backups.</p>
        <Select aria-label="Record type" value={type} onChange={(e) => setType(e.target.value as RecordType)} className="max-w-xs">
          {EXTENSIBLE_TYPES.map((t) => (
            <option key={t} value={t}>
              {MODULES[t].plural}
            </option>
          ))}
        </Select>
        {fields.length > 0 && (
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
            {fields.map((f) => (
              <li key={f.key} className={cx('flex items-center gap-3 px-4 py-2.5', f.archived && 'opacity-55')}>
                <span className="flex-1">{f.label}</span>
                <span className="text-sm text-muted">{f.kind}</span>
                <Button size="sm" variant="ghost" onClick={() => void updateSettings({ customFields: { ...s.customFields, [type]: fields.map((x) => (x.key === f.key ? { ...x, archived: !x.archived } : x)) } })}>
                  {f.archived ? 'Restore' : 'Archive'}
                </Button>
              </li>
            ))}
          </ul>
        )}
        {fieldForm('type')}
      </section>

      <section className="space-y-4">
        <h2 className="font-semibold">Custom portfolio sections</h2>
        <p className="text-sm text-muted">For anything that doesn't fit — e.g. “Camps & outreach” or “Medicolegal training”. Each appears as a tab in Portfolio.</p>
        <form
          className="flex max-w-md gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!sectionName.trim()) return;
            const id = uid().slice(0, 8);
            await updateSettings({ customSections: [...s.customSections, { id, label: sectionName.trim(), fields: [] }] });
            setSectionName('');
            setSectionId(id);
          }}
        >
          <Input aria-label="Section name" value={sectionName} onChange={(e) => setSectionName(e.target.value)} placeholder="New section name" />
          <Button type="submit" icon={<Plus size={16} />}>
            Add section
          </Button>
        </form>
        {s.customSections.length > 0 && (
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
            {s.customSections.map((x) => (
              <li key={x.id} className={cx('px-4 py-3', x.archived && 'opacity-55')}>
                <div className="flex items-center gap-3">
                  <button type="button" className="flex-1 text-left font-medium hover:underline" onClick={() => setSectionId(sectionId === x.id ? '' : x.id)}>
                    {x.label}
                  </button>
                  <span className="text-sm text-muted">Title, date, notes{x.fields.length ? ` + ${x.fields.length} field${x.fields.length > 1 ? 's' : ''}` : ''}</span>
                  <Button size="sm" variant="ghost" onClick={() => void updateSettings({ customSections: s.customSections.map((y) => (y.id === x.id ? { ...y, archived: !y.archived } : y)) })}>
                    {x.archived ? 'Restore' : 'Archive'}
                  </Button>
                </div>
                {sectionId === x.id && (
                  <div className="mt-4 space-y-3 border-t border-line pt-4">
                    {x.fields.map((f) => (
                      <p key={f.key} className="text-sm">
                        {f.label} <span className="text-muted">· {f.kind}</span>
                      </p>
                    ))}
                    {fieldForm('section')}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/* ---------------- reminders ---------------- */

function ReminderSettingsView() {
  const { settings: s, updateSettings, toast } = useApp();
  const r = s.reminders;
  const set = (patch: Partial<typeof r>) => void updateSettings({ reminders: { ...r, ...patch } });
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const perm = notificationsSupported() ? Notification.permission : 'unsupported';
  return (
    <div className="space-y-8">
      <section className="space-y-4 rounded-2xl border border-line bg-surface p-4">
        <Toggle
          checked={r.todo && perm === 'granted'}
          onChange={async (on) => {
            if (on && (await requestNotificationPermission()) !== 'granted') return toast('Notifications are not allowed for this app. The calendar button on the To-do list still works.');
            set({ todo: on });
          }}
          label="Today’s to-do list"
          description="A notification each morning with what is due, and one at any time you set on an item. Works while the app is open or still in the background."
        />
        <Field label="Morning time" htmlFor="r-todo"><Input id="r-todo" type="time" className="max-w-xs" value={r.todoTime} onChange={(e) => e.target.value && set({ todoTime: e.target.value })} /></Field>
      </section>
      <Toggle checked={r.enabled} onChange={(enabled) => set({ enabled })} label="Daily check-in" description="A quiet question on the Today screen at the end of the day: anything to record?" />
      {r.enabled && (
        <div className="space-y-6 rounded-xl border border-line bg-surface p-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Time" htmlFor="r-time">
              <Input id="r-time" type="time" value={r.dailyTime} onChange={(e) => set({ dailyTime: e.target.value })} />
            </Field>
            <Field label="Quiet hours from" htmlFor="r-qs">
              <Input id="r-qs" type="time" value={r.quietStart} onChange={(e) => set({ quietStart: e.target.value })} />
            </Field>
            <Field label="Until" htmlFor="r-qe">
              <Input id="r-qe" type="time" value={r.quietEnd} onChange={(e) => set({ quietEnd: e.target.value })} />
            </Field>
          </div>
          <div>
            <p className="mb-2 text-sm font-medium">Days</p>
            <div className="flex flex-wrap gap-1.5">
              {days.map((d, i) => {
                const on = r.days.includes(i);
                return (
                  <button key={d} type="button" aria-pressed={on} onClick={() => set({ days: on ? r.days.filter((x) => x !== i) : [...r.days, i].sort() })} className={cx('h-10 w-12 rounded-lg border text-sm', on ? 'border-accent bg-accent/10 font-medium' : 'border-line text-muted')}>
                    {d}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
      <Toggle checked={r.weeklyEnabled} onChange={(weeklyEnabled) => set({ weeklyEnabled })} label="Weekly check-in" description="Lists days without entries, research not updated for a month and operations not signed off yet." />
      {r.weeklyEnabled && (
        <Row label="Weekly check-in day">
          <Select aria-label="Weekly check-in day" value={r.weeklyDay} onChange={(e) => set({ weeklyDay: Number(e.target.value) })} className="max-w-xs">
            {['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((d, i) => (
              <option key={d} value={i}>
                {d}
              </option>
            ))}
          </Select>
        </Row>
      )}
      <section className="space-y-3 rounded-3xl border border-line bg-surface p-5">
        <h2 className="text-lg font-bold">Remind me through my phone’s calendar</h2>
        <p className="text-muted">The dependable way on iPhone and Android: your calendar alerts you even when this app is closed. Uses the time and days above.</p>
        <Button icon={<CalendarPlus size={18} />} onClick={() => void saveFile('Record today.ics', dailyReminderICS(r.dailyTime, r.days.length ? r.days : [0, 1, 2, 3, 4, 5, 6], location.origin + location.pathname), 'text/calendar').then(() => toast('Open the file to add it to your calendar'), (e: Error) => toast(e.message))}>Add to my calendar</Button>
      </section>
      <section className="space-y-2">
        <Toggle
          checked={r.browserNotifications && perm === 'granted'}
          onChange={async (on) => {
            if (!on) return set({ browserNotifications: false });
            const p = await requestNotificationPermission();
            if (p === 'granted') set({ browserNotifications: true });
            else toast(p === 'unsupported' ? 'This browser or view cannot show notifications. Reminders will appear in the app.' : 'Notifications are blocked for this site. Reminders will appear in the app.');
          }}
          label="Also show a system notification"
          description={
            <>
              <Bell size={13} className="mr-1 inline" />
              Shown while the app is open (or installed and running in the background). Browsers do not guarantee exact timing when the app is closed.
            </>
          }
        />
        {perm === 'denied' && <p className="text-sm text-muted">Notifications are blocked in your browser settings for this site.</p>}
      </section>
    </div>
  );
}

/* ---------------- trash and data ---------------- */

function DataSettings() {
  const { settings: s, toast, openRecord, navigate } = useApp();
  const [wipe, setWipe] = useState(false);
  const [wipeText, setWipeText] = useState('');
  const trash = useLiveQuery(() => db.records.filter((r) => !!r.deletedAt).toArray(), []) ?? [];
  const history = useLiveQuery(() => db.history.orderBy('at').reverse().limit(100).toArray(), []) ?? [];
  const hasDemo = useLiveQuery(async () => (await db.records.filter((r) => !!r.isDemo).count()) + (await db.notes.filter((n) => !!n.isDemo).count()), []) ?? 0;

  return (
    <div className="space-y-10">
      <p>Backups, versions and Google Drive are on the <button type="button" className="font-semibold text-accent underline underline-offset-2" onClick={() => navigate('backup')}>Backup screen</button>.</p>

      <section className="space-y-3">
        <h2 className="font-semibold">Demo data</h2>
        {hasDemo ? (
          <Button
            variant="danger"
            onClick={async () => {
              const n = await removeDemoData();
              toast(`${n} demo entries removed`);
            }}
          >
            Remove {hasDemo} demo entries
          </Button>
        ) : (
          <Button onClick={async () => toast(`${await loadDemoData()} demo entries added — each is labelled “Demo”`)}>Add demo entries</Button>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">Trash</h2>
        {trash.length === 0 ? (
          <p className="text-sm text-muted">Empty. Deleted entries come here and can be restored.</p>
        ) : (
          <>
            <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
              {trash.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-2 px-4 py-2.5">
                  <span className="text-xs text-muted w-24">{MODULES[r.type].label}</span>
                  <span className="flex-1 truncate">{recordTitle(r.type, r.data)}</span>
                  <span className="text-xs text-muted">Deleted {formatDate(r.deletedAt!, s.dateFormat)}</span>
                  <Button size="sm" icon={<RotateCcw size={14} />} onClick={() => void restoreRecord(r.id).then(() => toast('Restored', { action: { label: 'View', run: () => openRecord(r.id) } }))}>
                    Restore
                  </Button>
                  <button type="button" aria-label="Delete permanently" className="p-2 text-muted hover:text-danger" onClick={() => void purgeRecord(r.id)}>
                    <Trash2 size={16} />
                  </button>
                </li>
              ))}
            </ul>
            <Button variant="danger" onClick={async () => {
              for (const r of trash) await purgeRecord(r.id);
              toast('Trash emptied');
            }}>
              Empty trash
            </Button>
          </>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold">Edit history</h2>
        <p className="text-sm text-muted">A local log of created, edited, verified, exported and deleted entries.</p>
        <ul tabIndex={0} aria-label="Edit history" className="max-h-80 overflow-y-auto divide-y divide-line rounded-xl border border-line bg-surface text-sm">
          {history.map((h) => (
            <li key={h.id} className="flex gap-3 px-4 py-2">
              <span className="w-20 shrink-0 capitalize text-muted">{h.action}</span>
              <span className="flex-1 truncate">{h.summary}</span>
              <span className="shrink-0 text-xs text-muted">
                {formatDate(h.at, s.dateFormat)} {formatTime(h.at, s.timeFormat)}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-3 rounded-xl border border-danger/30 p-4">
        <h2 className="font-semibold text-danger">Delete all data on this device</h2>
        <p className="text-sm text-muted">Removes every entry, note, recording, file and setting from this browser, and disconnects it from Google Drive. Backups already in Drive stay there.</p>
        <Button variant="danger" onClick={() => setWipe(true)}>
          Delete everything…
        </Button>
      </section>
      <ConfirmDialog
        open={wipe}
        title="Delete all OrthoPortfolio data?"
        confirmLabel="Delete everything"
        danger
        onCancel={() => (setWipe(false), setWipeText(''))}
        onConfirm={async () => {
          if (wipeText !== 'DELETE') return toast('Type DELETE to confirm');
          await db.delete();
          try {
            localStorage.removeItem('op-theme');
          } catch {
            /* ignore */
          }
          location.reload();
        }}
      >
        <label className="mt-3 block text-sm">
          Type DELETE to confirm
          <Input value={wipeText} onChange={(e) => setWipeText(e.target.value)} className="mt-1" />
        </label>
      </ConfirmDialog>
    </div>
  );
}

/* ---------------- privacy ---------------- */

function PrivacySettings() {
  return (
    <div className="space-y-6 text-[0.9375rem] leading-relaxed">
      <Notice tone="accent" icon={<ShieldAlert size={18} />}>
        OrthoPortfolio is a personal professional portfolio. It must never hold patient-identifiable information: no patient names, UHID/MRN or IP numbers, phone numbers, addresses, identifiable photographs or imaging, unredacted reports or EMR screenshots. The app warns you when text looks like it contains one.
      </Notice>
      <section>
        <h2 className="font-semibold">Where your data is</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-muted">
          <li>Records, notes, recordings and files are stored in this browser (IndexedDB) on this device. There is no OrthoPortfolio account or server.</li>
          <li>Small display preferences are also kept in local storage so the theme loads without a flash.</li>
          <li>Backup files you download are yours to keep. Nothing is uploaded unless you connect Google Drive.</li>
          <li>If you connect Google Drive, backups go straight from this device to a script in your own Google account, and into your own Drive.</li>
        </ul>
      </section>
      <section>
        <h2 className="font-semibold">When anything leaves the device</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-muted">
          <li>Only if you choose a remote transcription engine or cloud organising in Settings → Voice, and only after you allow it. The recording screen always shows whether transcription is local or remote.</li>
          <li>Stored audio is never sent automatically. Cloud organising sends the note text only.</li>
          <li>The app itself loads nothing from other companies: no analytics, no outside fonts.</li>
        </ul>
      </section>
      <section>
        <h2 className="font-semibold">Encryption</h2>
        <p className="mt-2 text-muted">Backups locked with a password use AES-256, with a key made from your password. Without the password nobody can open them. The on-device database itself is not encrypted by the app; protect your device with a passcode and keep the browser profile private.</p>
      </section>
    </div>
  );
}


