import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/db';
import { saveSettings } from '@/db/repo';
import { mergeSettings, type AppSettings } from '@/domain/settings';
import type { FieldValue, RecordType } from '@/domain/types';
import { cx } from '@/lib/util';

/* ---------------- routing (plain #name hashes) ---------------- */

export const SECTIONS = ['today', 'inbox', 'todo', 'cases', 'research', 'portfolio', 'career', 'backup', 'settings'] as const;
export type Section = (typeof SECTIONS)[number];

export function parseRoute(hash: string): { section: Section; tab?: string } {
  const h = hash.replace(/^#/, '');
  const [first, ...rest] = h.split('-');
  const section = (SECTIONS as readonly string[]).includes(first) ? (first as Section) : 'today';
  return { section, tab: rest.length ? rest.join('-') : undefined };
}

export function useHashRoute() {
  const [hash, setHash] = useState(() => (typeof location !== 'undefined' ? location.hash : ''));
  useEffect(() => {
    const on = () => {
      setHash(location.hash);
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const navigate = useCallback((name: string) => {
    if (location.hash.replace(/^#/, '') === name) return;
    location.hash = name;
  }, []);
  return { ...parseRoute(hash), navigate };
}

/* ---------------- overlays ---------------- */

export interface EditorRequest {
  type: RecordType;
  id?: string;
  defaults?: Record<string, FieldValue>;
  parentId?: string | null;
  quick?: boolean;
  sectionId?: string;
  /** Runs after a new entry is saved, e.g. to tick off the plan it came from */
  onSaved?: (id: string) => void;
}

export interface CaptureRequest {
  mode?: 'voice' | 'type' | 'upload';
  noteId?: string;
  prompt?: string;
  text?: string;
}

interface Toast {
  id: number;
  text: string;
  tone?: 'neutral' | 'danger';
  action?: { label: string; run: () => void };
  stay?: boolean;
}

interface AppCtx {
  settings: AppSettings;
  ready: boolean;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  toast: (text: string, opts?: { tone?: Toast['tone']; action?: Toast['action']; stay?: boolean }) => void;
  /** Filter handed to the Case Log, e.g. from the body map */
  caseFilter: Record<string, string>;
  setCaseFilter: (f: Record<string, string>) => void;
  capture: CaptureRequest | null;
  openCapture: (r?: CaptureRequest) => void;
  closeCapture: () => void;
  editor: EditorRequest | null;
  openEditor: (r: EditorRequest) => void;
  closeEditor: () => void;
  recordId: string | null;
  openRecord: (id: string | null) => void;
  searchOpen: boolean;
  setSearchOpen: (v: boolean) => void;
  navigate: (name: string) => void;
}

const Ctx = createContext<AppCtx | null>(null);

export function useApp(): AppCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useApp outside provider');
  return c;
}

export function AppProvider({ children, navigate }: { children: ReactNode; navigate: (n: string) => void }) {
  const row = useLiveQuery(() => db.settings.get('app'), [], null);
  const settings = useMemo(() => mergeSettings(row?.value as Partial<AppSettings> | undefined), [row]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seq = useRef(0);
  const [capture, setCapture] = useState<CaptureRequest | null>(null);
  const [editor, setEditor] = useState<EditorRequest | null>(null);
  const [recordId, setRecordId] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [caseFilter, setCaseFilter] = useState<Record<string, string>>({});

  const toast = useCallback<AppCtx['toast']>((text, opts) => {
    const id = ++seq.current;
    setToasts((t) => [...t.slice(-2), { id, text, ...opts }]);
    if (!opts?.stay) setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), opts?.action || opts?.tone ? 8000 : 4000);
  }, []);

  const value: AppCtx = {
    settings,
    ready: row !== null,
    updateSettings: async (patch) => {
      await saveSettings(patch);
    },
    toast,
    caseFilter,
    setCaseFilter,
    capture,
    openCapture: (r = {}) => setCapture(r),
    closeCapture: () => setCapture(null),
    editor,
    openEditor: (r) => setEditor(r),
    closeEditor: () => setEditor(null),
    recordId,
    openRecord: setRecordId,
    searchOpen,
    setSearchOpen,
    navigate,
  };

  return (
    <Ctx.Provider value={value}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(9.6rem+env(safe-area-inset-bottom))] md:bottom-6 z-[70] flex flex-col items-center gap-2 px-4">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={cx(
              'anim-in pointer-events-auto flex items-center gap-4 rounded-2xl px-4 py-3 text-[0.9375rem] shadow-lg max-w-md',
              t.tone === 'danger' ? 'bg-danger text-accent-ink' : 'bg-ink text-bg',
            )}
          >
            <span>{t.text}</span>
            {t.action && (
              <button
                type="button"
                className="font-semibold underline underline-offset-2"
                onClick={() => {
                  t.action!.run();
                  setToasts((x) => x.filter((y) => y.id !== t.id));
                }}
              >
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
