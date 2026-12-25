import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Mic, Search, X } from 'lucide-react';
import { useApp } from '@/app/state';
import { db } from '@/db/db';
import { DemoBadge } from '@/components/ui';
import { MODULES } from '@/domain/modules';
import type { RecordType } from '@/domain/types';
import { cx, formatDate, formatTime } from '@/lib/util';
import { search } from '@/services/search';

const FILTERS: { id: string; label: string; types?: (RecordType | 'note')[] }[] = [
  { id: 'all', label: 'All' },
  { id: 'cases', label: 'Cases', types: ['case', 'followup', 'plan', 'technique'] },
  { id: 'research', label: 'Research', types: ['research', 'publication'] },
  { id: 'portfolio', label: 'Portfolio', types: ['audit', 'cpd', 'teaching', 'clinical', 'achievement', 'custom'] },
  { id: 'documents', label: 'Documents', types: ['document'] },
  { id: 'career', label: 'Career', types: ['pathway', 'requirement', 'application', 'offer'] },
  { id: 'tasks', label: 'Tasks', types: ['task'] },
  { id: 'notes', label: 'Voice notes', types: ['note'] },
];

export function SearchOverlay() {
  const { searchOpen, setSearchOpen } = useApp();
  if (!searchOpen) return null;
  return <Inner onClose={() => setSearchOpen(false)} />;
}

function Inner({ onClose }: { onClose: () => void }) {
  const { openRecord, openCapture, settings } = useApp();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const records = useLiveQuery(() => db.records.toArray(), []) ?? [];
  const notes = useLiveQuery(() => db.notes.toArray(), []) ?? [];
  const tags = useLiveQuery(() => db.tags.toArray(), []) ?? [];
  const recent = useLiveQuery(() => db.history.orderBy('at').reverse().limit(10).toArray(), []) ?? [];
  const hits = useMemo(() => search(q, records, notes, tags, { types: FILTERS.find((f) => f.id === filter)?.types }), [q, records, notes, tags, filter]);

  useEffect(() => {
    setTimeout(() => input.current?.focus(), 20);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  useEffect(() => setActive(0), [q, filter]);

  const open = (i: number) => {
    const h = hits[i];
    if (!h) return;
    onClose();
    if (h.kind === 'note') openCapture({ noteId: h.id });
    else openRecord(h.id);
  };

  return (
    <div className="fixed inset-0 z-[55] flex items-start justify-center bg-black/30 p-0 md:p-6 md:pt-[10vh]" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Search" onClick={(e) => e.stopPropagation()} className="anim-in flex h-full w-full max-w-2xl flex-col overflow-hidden bg-bg shadow-2xl md:h-auto md:max-h-[75vh] md:rounded-2xl md:border md:border-line">
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search size={20} className="text-muted" />
          <input
            ref={input}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActive((a) => Math.min(a + 1, hits.length - 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActive((a) => Math.max(a - 1, 0));
              } else if (e.key === 'Enter') open(active);
            }}
            role="combobox"
            aria-expanded={hits.length > 0}
            aria-controls="search-results"
            aria-activedescendant={hits[active] ? `sr-${hits[active].id}` : undefined}
            placeholder="Search procedures, hospitals, supervisors, papers, courses, tags…"
            className="h-14 flex-1 bg-transparent text-base outline-none"
          />
          <button type="button" aria-label="Close search" onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-lg text-muted hover:bg-raised">
            <X size={20} />
          </button>
        </div>
        <div className="flex gap-1.5 overflow-x-auto scrollbar-none border-b border-line px-4 py-2" role="group" aria-label="Filter results">
          {FILTERS.map((f) => (
            <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)} className={cx('h-10 shrink-0 rounded-full px-3 text-sm', filter === f.id ? 'bg-ink text-bg' : 'text-muted hover:bg-raised')}>
              {f.label}
            </button>
          ))}
        </div>
        <div className="flex-1 overflow-y-auto">
          {!q.trim() ? (
            <div className="p-4">
              <h3 className="mb-2 text-xs font-semibold text-muted">Recent activity</h3>
              {recent.length === 0 && <p className="text-sm text-muted">Nothing yet.</p>}
              <ul className="space-y-0.5">
                {recent.map((h) => (
                  <li key={h.id}>
                    <button
                      type="button"
                      disabled={!h.recordId || h.recordType === 'note' || h.action === 'purged'}
                      onClick={() => {
                        onClose();
                        if (h.recordId) openRecord(h.recordId);
                      }}
                      className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-sm hover:bg-raised disabled:hover:bg-transparent"
                    >
                      <span className="w-16 shrink-0 capitalize text-muted">{h.action}</span>
                      <span className="flex-1 truncate">{h.summary}</span>
                      <span className="text-xs text-muted">
                        {formatDate(h.at, settings.dateFormat)} {formatTime(h.at, settings.timeFormat)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : hits.length === 0 ? (
            <div className="p-8 text-center text-muted">
              No matches.{' '}
              <button type="button" className="text-accent hover:underline inline-flex items-center gap-1" onClick={() => (onClose(), openCapture())}>
                <Mic size={14} /> Record something new
              </button>
            </div>
          ) : (
            <ul id="search-results" role="listbox" className="p-2">
              {hits.map((h, i) => (
                <li key={h.kind + h.id} id={`sr-${h.id}`} role="option" aria-selected={i === active}>
                  <button type="button" onMouseEnter={() => setActive(i)} onClick={() => open(i)} className={cx('flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left', i === active && 'bg-raised')}>
                    <span className="mt-0.5 w-24 shrink-0 text-xs text-muted">{h.type === 'note' ? 'Voice note' : MODULES[h.type].label}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate font-medium">{h.title}</span>
                        {h.isDemo && <DemoBadge />}
                      </span>
                      {(h.snippet || h.subtitle) && <span className="block truncate text-sm text-muted">{h.snippet || h.subtitle}</span>}
                    </span>
                    {h.date && <span className="shrink-0 text-xs text-muted">{formatDate(h.date, settings.dateFormat)}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
