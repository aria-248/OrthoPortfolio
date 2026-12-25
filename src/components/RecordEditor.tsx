import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Paperclip, ShieldAlert, Trash2 } from 'lucide-react';
import { useApp } from '@/app/state';
import { db, storageErrorMessage } from '@/db/db';
import { createRecord, findDuplicates, updateRecord, ValidationError } from '@/db/repo';
import { MODULES, fieldsFor, recordTitle, type FieldDef } from '@/domain/modules';
import type { FieldValue, FileRow, ProRecord, RecordType } from '@/domain/types';
import { formatBytes, normalise, nowISO, uid } from '@/lib/util';
import { saveFile } from '@/services/platform/host';
import { scanRecordData } from '@/services/privacy';
import { RecordForm, TagInput } from './RecordForm';
import { Button, ConfirmDialog, Notice, Sheet } from './ui';

export function useFieldDefs(type: RecordType, sectionId?: string): FieldDef[] {
  const { settings } = useApp();
  return useMemo(() => {
    const section = type === 'custom' ? settings.customSections.find((s) => s.id === sectionId) : undefined;
    return fieldsFor(type, settings.customFields, section);
  }, [type, sectionId, settings.customFields, settings.customSections]);
}

const CLINICAL_TYPES: RecordType[] = ['case', 'followup', 'clinical', 'audit', 'plan', 'technique'];

export function PrivacyReminder() {
  return (
    <Notice tone="accent" icon={<ShieldAlert size={18} />}>
      Record professional activity only. Never enter patient names, UHID/MRN, phone numbers, addresses, identifiable photos or images, or EMR screenshots.
    </Notice>
  );
}

export function RecordEditor() {
  const { editor, closeEditor, toast, openRecord } = useApp();
  if (!editor) return null;
  return <EditorInner key={`${editor.type}-${editor.id ?? 'new'}`} onClose={closeEditor} toast={toast} openRecord={openRecord} />;
}

function EditorInner({ onClose, toast, openRecord }: { onClose: () => void; toast: ReturnType<typeof useApp>['toast']; openRecord: (id: string) => void }) {
  const { editor } = useApp();
  const req = editor!;
  const existing = useLiveQuery(() => (req.id ? db.records.get(req.id) : undefined), [req.id]);
  const sectionId = (existing?.data.sectionId as string | undefined) ?? req.sectionId;
  const fields = useFieldDefs(req.type, sectionId);
  const mod = MODULES[req.type];
  const [data, setData] = useState<Record<string, FieldValue | undefined>>(() => ({ ...(mod.defaults ?? {}), ...(req.defaults ?? {}), ...(req.sectionId ? { sectionId: req.sectionId } : {}) }));
  const [tags, setTags] = useState<string[]>([]);
  const [attachments, setAttachments] = useState<string[]>([]);
  const [quick, setQuick] = useState(!req.id && req.quick !== false);
  const [errors, setErrors] = useState<string[]>([]);
  const [dupes, setDupes] = useState<ProRecord[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(!req.id);

  useEffect(() => {
    if (existing && !loaded) {
      setData(existing.data);
      setTags(existing.tags);
      setAttachments(existing.attachments ?? []);
      setLoaded(true);
    }
  }, [existing, loaded]);

  const files = useLiveQuery(async () => (attachments.length ? ((await db.files.bulkGet(attachments)).filter(Boolean) as FileRow[]) : []), [attachments.join(',')]) ?? [];
  const privacy = useMemo(() => (CLINICAL_TYPES.includes(req.type) ? scanRecordData(data) : []), [data, req.type]);

  const save = async (force = false) => {
    setBusy(true);
    setErrors([]);
    try {
      if (!req.id && !force) {
        const d = await findDuplicates(req.type, data);
        if (d.length) {
          setDupes(d);
          setBusy(false);
          return;
        }
      }
      let rec: ProRecord;
      if (req.id) rec = await updateRecord(req.id, { data, tags, attachments });
      else {
        rec = await createRecord(req.type, data, { tags, attachments, parentId: req.parentId ?? null, fields });
        for (const f of attachments) await db.files.update(f, { recordId: rec.id });
        req.onSaved?.(rec.id);
      }
      toast(req.id ? 'Changes saved' : `${mod.label} saved`, req.id ? undefined : { action: { label: 'View', run: () => openRecord(rec.id) } });
      onClose();
    } catch (e) {
      if (e instanceof ValidationError) {
        setErrors(e.errors);
        setQuick(false);
      } else setErrors([storageErrorMessage(e)]);
    } finally {
      setBusy(false);
    }
  };

  /** A procedure from the list already knows its part of the body and subspecialty; both stay editable */
  const filled = useRef<Record<string, FieldValue>>({});
  const change = (k: string, v: FieldValue | undefined) => {
    setData((d) => ({ ...d, [k]: v }));
    if (k !== 'procedure' || !fields.some((f) => f.key === 'region') || typeof v !== 'string') return;
    void db.taxonomy.where('kind').equals('procedure').filter((t) => normalise(t.label) === normalise(v)).first().then((t) => {
      const meta = (t?.meta ?? {}) as Record<string, string | undefined>;
      setData((d) => {
        if (d.procedure !== v) return d;
        const next = { ...d };
        for (const key of ['region', 'subspecialty']) if (!next[key] || next[key] === filled.current[key]) {
          next[key] = meta[key];
          if (meta[key]) filled.current[key] = meta[key]!;
        }
        return next;
      });
    });
  };

  const addFiles = async (list: FileList | null) => {
    if (!list) return;
    const ids: string[] = [];
    try {
      for (const f of Array.from(list)) {
        const id = uid();
        await db.files.add({ id, name: f.name, mime: f.type || 'application/octet-stream', size: f.size, blob: f, createdAt: nowISO(), recordId: req.id ?? null });
        ids.push(id);
      }
      setAttachments((a) => [...a, ...ids]);
    } catch (e) {
      toast(storageErrorMessage(e), { tone: 'danger' });
    }
  };

  const title = req.id ? `Edit ${mod.label.toLowerCase()}` : `New ${mod.label.toLowerCase()}`;

  return (
    <Sheet
      open
      onClose={onClose}
      title={title}
      wide={!quick}
      footer={
        <>
          {quick && (
            <Button variant="ghost" className="mr-auto" onClick={() => setQuick(false)}>
              More details
            </Button>
          )}
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={busy || !loaded} onClick={() => save()}>
            {req.id ? 'Save changes' : 'Save'}
          </Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        className="space-y-6"
      >
        {CLINICAL_TYPES.includes(req.type) && <p className="flex items-start gap-2 text-sm text-muted"><ShieldAlert size={17} className="mt-0.5 shrink-0 text-accent" />Never enter patient names, hospital numbers or identifiable photos.</p>}
        {privacy.length > 0 && (
          <Notice tone="danger" icon={<ShieldAlert size={18} />}>
            <p className="font-medium">This may contain patient-identifiable information:</p>
            <ul className="mt-1 list-disc pl-5">
              {privacy.map((p) => (
                <li key={p.match}>
                  {p.message}: <q>{p.match}</q>
                </li>
              ))}
            </ul>
            <p className="mt-1">Remove it before saving.</p>
          </Notice>
        )}
        <RecordForm type={req.type} fields={fields} value={data} onChange={change} errors={errors} quick={quick} meta={existing?.fieldMeta} />
        {!quick && (
          <>
            <TagInput value={tags} onChange={setTags} />
            <div className="space-y-2">
              <p className="text-sm font-medium">{req.type === 'document' ? 'Document file' : req.type === 'cpd' ? 'Certificate or evidence' : 'Attachments'}</p>
              {req.type !== 'document' && CLINICAL_TYPES.includes(req.type) && <p className="text-xs text-muted">Evidence such as a signed logbook page. No patient images.</p>}
              <ul className="space-y-1">
                {files.filter(Boolean).map((f) => (
                  <li key={f!.id} className="flex items-center gap-2 text-sm">
                    <Paperclip size={16} className="text-muted" />
                    <button type="button" className="truncate underline-offset-2 hover:underline" onClick={() => void saveFile(f!.name, f!.blob, f!.mime).catch((e) => toast(e.message))}>
                      {f!.name}
                    </button>
                    <span className="text-muted text-xs">{formatBytes(f!.size)}</span>
                    <button type="button" aria-label={`Remove ${f!.name}`} className="ml-auto p-2 text-muted hover:text-danger" onClick={() => setAttachments((a) => a.filter((x) => x !== f!.id))}>
                      <Trash2 size={16} />
                    </button>
                  </li>
                ))}
              </ul>
              <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-line px-3 text-sm hover:bg-raised focus-within:ring-2 focus-within:ring-accent">
                <Paperclip size={16} /> Attach file
                <input type="file" className="sr-only" multiple onChange={(e) => void addFiles(e.target.files)} />
              </label>
            </div>
          </>
        )}
        <button type="submit" className="hidden" />
      </form>
      <ConfirmDialog
        open={!!dupes}
        title="This looks like an entry you already have"
        body={
          <>
            {dupes?.map((d) => (
              <span key={d.id} className="block">
                {recordTitle(d.type, d.data)} {d.data.date ? `· ${String(d.data.date)}` : ''}
              </span>
            ))}
            <span className="block mt-2">Save it anyway as a separate entry?</span>
          </>
        }
        confirmLabel="Save anyway"
        onCancel={() => setDupes(null)}
        onConfirm={() => {
          setDupes(null);
          void save(true);
        }}
      />
    </Sheet>
  );
}
