import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Archive, ArchiveRestore, Search, Trash2, Wand2 } from 'lucide-react';
import { useApp } from '@/app/state';
import { db } from '@/db/db';
import { deleteNote } from '@/db/repo';
import { SwipeRow } from '@/components/SwipeRow';
import { TagChip, TagInput } from '@/components/RecordForm';
import { Button, ConfirmDialog, DemoBadge, Empty, Input, PageHeader, Pill, Tabs, Textarea } from '@/components/ui';
import type { NoteStatus, VoiceNote } from '@/domain/types';
import { cx, formatDuration, formatDate, formatTime, normalise, nowISO } from '@/lib/util';

const STATUS: Record<NoteStatus, { label: string; tone: 'neutral' | 'accent' | 'warn' | 'ok' }> = {
  unprocessed: { label: 'Not written up', tone: 'neutral' },
  transcribed: { label: 'Not organised', tone: 'accent' },
  awaiting_review: { label: 'To check', tone: 'warn' },
  partially_converted: { label: 'Partly saved', tone: 'warn' },
  converted: { label: 'Saved', tone: 'ok' },
  archived: { label: 'Archived', tone: 'neutral' },
};

type Filter = 'open' | 'converted' | 'archived';

export default function InboxView() {
  const { settings } = useApp();
  const notes = useLiveQuery(() => db.notes.orderBy('createdAt').reverse().toArray(), []) ?? [];
  const tags = useLiveQuery(() => db.tags.toArray(), []) ?? [];
  const [filter, setFilter] = useState<Filter>('open');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const tagName = new Map(tags.map((t) => [t.id, t]));

  const counts = useMemo(() => {
    const c = { open: 0, converted: 0, archived: 0 };
    for (const n of notes) {
      if (n.status === 'converted') c.converted++;
      else if (n.status === 'archived') c.archived++;
      else c.open++;
    }
    return c;
  }, [notes]);

  const shown = notes.filter((n) => {
    if (filter === 'open' && (n.status === 'converted' || n.status === 'archived')) return false;
    if (filter === 'converted' && n.status !== 'converted') return false;
    if (filter === 'archived' && n.status !== 'archived') return false;
    if (q.trim()) {
      const hay = normalise(`${n.transcript} ${n.comments ?? ''} ${n.tags.map((t) => tagName.get(t)?.label ?? '').join(' ')}`);
      return normalise(q).split(' ').every((w) => hay.includes(w));
    }
    return true;
  });

  return (
    <div>
      <PageHeader title="Inbox" subtitle="Notes you have spoken or typed. Slide one to the left, or tap ⋯, to archive or delete it." />
      {notes.length > 6 && <div className="relative mb-4">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <Input aria-label="Search notes" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search notes" className="pl-9" />
      </div>}
      <Tabs
        label="Note status"
        value={filter}
        onChange={setFilter}
        tabs={[
          { value: 'open', label: 'Waiting', count: counts.open },
          { value: 'converted', label: 'Saved as entries', count: counts.converted },
          { value: 'archived', label: 'Archived', count: counts.archived },
        ]}
      />
      {shown.length === 0 ? (
        <Empty title={filter === 'open' ? 'Nothing waiting' : 'No notes here'}>{filter === 'open' ? 'Notes you save for later appear here.' : null}</Empty>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
          {shown.map((n) => (
            <NoteRow key={n.id} n={n} expanded={open === n.id} onToggle={() => setOpen(open === n.id ? null : n.id)} tagName={tagName} df={settings.dateFormat} tf={settings.timeFormat} />
          ))}
        </ul>
      )}
    </div>
  );
}

function NoteRow({ n, expanded, onToggle, tagName, df, tf }: { n: VoiceNote; expanded: boolean; onToggle: () => void; tagName: Map<string, { label: string; color: string }>; df: typeof DEFAULT_DF; tf: '24h' | '12h' }) {
  const { openCapture, toast, openRecord } = useApp();
  const [url, setUrl] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [comments, setComments] = useState(n.comments ?? '');
  const s = STATUS[n.status];

  useEffect(() => {
    if (!expanded || !n.audioId) return;
    let u: string | null = null;
    void db.audio.get(n.audioId).then((a) => {
      if (a) {
        u = URL.createObjectURL(a.blob);
        setUrl(u);
      }
    });
    return () => {
      if (u) URL.revokeObjectURL(u);
    };
  }, [expanded, n.audioId]);

  const patch = (p: Partial<VoiceNote>) => db.notes.update(n.id, { ...p, updatedAt: nowISO() });

  const archived = n.status === 'archived';
  const unarchive = () => void patch({ status: n.createdRecordIds.length ? 'converted' : n.transcript ? 'transcribed' : 'unprocessed' });
  const archive = () => void patch({ status: 'archived' }).then(() => toast('Archived', { action: { label: 'Undo', run: () => void patch({ status: n.status }) } }));
  const name = n.transcript.slice(0, 50) || (n.audioId ? 'recording' : 'empty note');

  return (
    <SwipeRow name={name} actions={[archived ? { label: 'Restore', icon: <ArchiveRestore size={19} />, run: unarchive } : { label: 'Archive', icon: <Archive size={19} />, run: archive }, { label: 'Delete', icon: <Trash2 size={19} />, danger: true, run: () => setConfirm(true) }]}>
      <button type="button" onClick={onToggle} aria-expanded={expanded} className="flex w-full items-start gap-3 py-[var(--row-y)] pl-4 pr-1 text-left">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
            <span>
              {formatDate(n.createdAt, df)} {formatTime(n.createdAt, tf)}
            </span>
            {n.duration ? <span>· {formatDuration(n.duration)}</span> : null}
            <Pill tone={s.tone}>{s.label}</Pill>
            {n.kind === 'recovered' && <Pill tone="warn">Recovered</Pill>}
            {n.isDemo && <DemoBadge />}
          </div>
          <p className={cx('mt-1', !expanded && 'line-clamp-2')}>{n.transcript || <span className="text-muted">{n.audioId ? 'Audio only — no transcript yet' : 'Empty note'}</span>}</p>
          {n.tags.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {n.tags.map((t) => (tagName.get(t) ? <TagChip key={t} label={tagName.get(t)!.label} color={tagName.get(t)!.color} /> : null))}
            </div>
          )}
        </div>
      </button>
      {expanded && (
        <div className="space-y-4 border-t border-line bg-bg/50 px-4 py-4">
          {url && <audio controls src={url} className="w-full" />}
          {n.createdRecordIds.length > 0 && (
            <div className="text-sm">
              <span className="text-muted">Created: </span>
              {n.createdRecordIds.map((id, i) => (
                <button key={id} type="button" className="text-accent hover:underline" onClick={() => openRecord(id)}>
                  {i ? ', ' : ''}entry {i + 1}
                </button>
              ))}
            </div>
          )}
          <TagInput value={n.tags} onChange={(tags) => void patch({ tags })} />
          <div className="space-y-1.5">
            <label className="text-sm font-medium" htmlFor={`c-${n.id}`}>
              Comments
            </label>
            <Textarea id={`c-${n.id}`} rows={2} value={comments} onChange={(e) => setComments(e.target.value)} onBlur={() => comments !== (n.comments ?? '') && void patch({ comments })} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" icon={<Wand2 size={16} />} onClick={() => openCapture({ noteId: n.id })}>
              {n.pendingDrafts?.length ? 'Check and save' : n.transcript ? 'Turn into entries' : 'Write it up'}
            </Button>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={confirm}
        title="Delete this note for good?"
        body={`The transcript${n.audioId ? ' and original audio' : ''} will be deleted and can’t be brought back. Entries you already saved from it stay.`}
        confirmLabel="Delete"
        danger
        onCancel={() => setConfirm(false)}
        onConfirm={async () => {
          await deleteNote(n.id);
          setConfirm(false);
          toast('Note deleted');
        }}
      />
    </SwipeRow>
  );
}

const DEFAULT_DF = 'DD MMM YYYY' as Parameters<typeof formatDate>[1];
