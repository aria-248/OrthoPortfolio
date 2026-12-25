import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { BriefcaseMedical, Download, FlaskConical, Globe2, Home, Inbox, Mic, ListTodo, Search, Bone, type LucideIcon } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/db';
import { ensureSeeded } from '@/db/repo';
import { displayName, isDarkMode } from '@/domain/settings';
import { cx, localISODate } from '@/lib/util';
import { Logo, hue } from '@/components/brand';
import { RecordDetail } from '@/components/RecordDetail';
import { RecordEditor } from '@/components/RecordEditor';
import { Button, Spinner } from '@/components/ui';
import { CaptureSheet } from '@/features/capture/CaptureSheet';
import { SearchOverlay } from '@/features/search/SearchOverlay';
import { JoinFromLink } from '@/features/backup/JoinFromLink';
import { Onboarding } from '@/features/settings/Onboarding';
import { Today } from '@/features/today/Today';
import { downloadBackup } from '@/services/backup/download';
import { recoverRecordings } from '@/services/recorder';
import { prefetchHostDictation } from '@/services/transcription/providers';
import { whisperEngineAvailable } from '@/services/transcription/whisper';
import { dailyCheckinDue, showSystemNotification } from '@/services/notifications/reminders';
import { isOpen, todoReminders } from '@/services/todo';
import { isFramed } from '@/services/platform/host';
import { startSync, useSync } from '@/services/sync/engine';
import { safety } from '@/services/sync/safety';
import { applyAppearance } from './appearance';
import { AppProvider, useApp, useHashRoute, type Section } from './state';
import { Boundary } from './Boundary';

const InboxView = lazy(() => import('@/features/inbox/Inbox'));
const Cases = lazy(() => import('@/features/cases/Cases'));
const Research = lazy(() => import('@/features/research/Research'));
const Portfolio = lazy(() => import('@/features/portfolio/Portfolio'));
const Career = lazy(() => import('@/features/career/Career'));
const Todo = lazy(() => import('@/features/todo/Todo'));
const Settings = lazy(() => import('@/features/settings/Settings'));
const Backup = lazy(() => import('@/features/backup/Backup'));

let waiting: ServiceWorker | null = null;

function registerWorker(): void {
  if (__SINGLE__ || import.meta.env.DEV || !('serviceWorker' in navigator) || isFramed() || location.protocol === 'file:') return;
  const had = !!navigator.serviceWorker.controller;
  const ready = (w: ServiceWorker) => {
    waiting = w;
    window.dispatchEvent(new Event('op-update'));
  };
  navigator.serviceWorker
    .register('./sw.js', { updateViaCache: 'none' })
    .then((reg) => {
      if (reg.waiting && had) ready(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        w?.addEventListener('statechange', () => {
          if (w.state === 'installed' && navigator.serviceWorker.controller) ready(w);
        });
      });
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void reg.update().catch(() => undefined));
    })
    .catch(() => undefined);
}

export function App() {
  const route = useHashRoute();
  const [booted, setBooted] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);

  useEffect(() => {
    let stop = () => {};
    (async () => {
      try {
        await ensureSeeded();
        const n = await recoverRecordings().catch(() => 0);
        if (n) sessionStorage.setItem('op-recovered', String(n));
        prefetchHostDictation();
        void whisperEngineAvailable();
        registerWorker();
        void navigator.storage?.persist?.().catch(() => false);
        stop = startSync();
        setBooted(true);
      } catch (e) {
        setBootError((e as Error).message || String(e));
      }
    })();
    return () => stop();
  }, []);

  if (bootError)
    return (
      <div className="mx-auto max-w-lg p-8">
        <h1 className="text-xl font-bold">This browser won’t let the app save anything</h1>
        <p className="mt-2 text-muted">OrthoPortfolio keeps your records in the browser’s storage, which could not be opened ({bootError}).</p>
        <p className="mt-2 text-muted">Private or incognito windows often block it. Open the app in a normal window.</p>
      </div>
    );
  if (!booted) return <div className="flex h-dvh items-center justify-center text-muted"><Spinner /></div>;
  return (
    <AppProvider navigate={route.navigate}>
      <Appearance />
      <Boundary>
        <Gate section={route.section} tab={route.tab} />
        <JoinFromLink />
      </Boundary>
    </AppProvider>
  );
}

function Appearance() {
  const { settings, ready } = useApp();
  const [host, setHost] = useState(() => document.documentElement.getAttribute('data-theme'));
  const [sysDark, setSysDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const on = () => setSysDark(mq.matches);
    mq.addEventListener('change', on);
    const mo = new MutationObserver(() => setHost(document.documentElement.getAttribute('data-theme')));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => {
      mq.removeEventListener('change', on);
      mo.disconnect();
    };
  }, []);
  useEffect(() => {
    if (ready) applyAppearance(settings, isDarkMode(settings.theme, host, sysDark));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, settings.theme, settings.look, settings.density, settings.fontScale, host, sysDark]);
  return null;
}

function Gate({ section, tab }: { section: Section; tab?: string }) {
  const { settings, ready } = useApp();
  if (!ready) return null;
  if (!settings.onboarded) return <Onboarding />;
  return <Shell section={section} tab={tab} />;
}

const NAV: { id: Section; label: string; icon: LucideIcon; hue: Parameters<typeof hue>[0] }[] = [
  { id: 'today', label: 'Today', icon: Home, hue: 'plan' },
  { id: 'cases', label: 'Case Log', icon: Bone, hue: 'case' },
  { id: 'research', label: 'Research', icon: FlaskConical, hue: 'research' },
  { id: 'portfolio', label: 'Portfolio', icon: BriefcaseMedical, hue: 'cpd' },
  { id: 'career', label: 'Career', icon: Globe2, hue: 'pathway' },
];

function useDownload(): [() => void, boolean] {
  const { toast } = useApp();
  const [busy, setBusy] = useState(false);
  return [
    () => {
      if (busy) return;
      setBusy(true);
      downloadBackup()
        .then((t) => toast(t), (e: Error) => toast(e.message, { tone: 'danger' }))
        .finally(() => setBusy(false));
    },
    busy,
  ];
}

function Shell({ section, tab }: { section: Section; tab?: string }) {
  const { navigate, openCapture, openEditor, setSearchOpen, settings, toast, updateSettings } = useApp();
  const inbox = useLiveQuery(() => db.notes.filter((n) => ['unprocessed', 'transcribed', 'awaiting_review', 'partially_converted'].includes(n.status)).count(), []) ?? 0;
  const today = localISODate();
  const dayList = useLiveQuery(() => db.records.where('type').anyOf('task', 'plan').filter((r) => !r.deletedAt && !r.isDemo).toArray(), []);
  const due = useMemo(() => (dayList ?? []).filter((r) => isOpen(r) && r.data.due && String(r.data.due) <= today), [dayList, today]);
  const sync = useSync();
  const [, tick] = useState(0);
  const [download, downloading] = useDownload();
  const safe = safety(sync, settings.backup.lastBackupAt);
  const name = displayName(settings.profile);

  useEffect(() => {
    const id = window.setInterval(() => tick((n) => n + 1), 60_000);
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    const onUpdate = () =>
      toast('A new version is ready', {
        action: {
          label: 'Update',
          run: () => {
            navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
            waiting?.postMessage('update-now');
          },
        },
        stay: true,
      });
    window.addEventListener('keydown', onKey);
    window.addEventListener('op-update', onUpdate);
    if (waiting) onUpdate();
    return () => {
      window.clearInterval(id);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('op-update', onUpdate);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Shortcuts from a long press on the app icon
  useEffect(() => {
    const go = () => {
      const h = location.hash;
      if (h !== '#record' && h !== '#add-case') return;
      history.replaceState(null, '', '#today');
      if (h === '#record') openCapture();
      else openEditor({ type: 'case', quick: true, defaults: { date: localISODate() } });
    };
    go();
    window.addEventListener('hashchange', go);
    return () => window.removeEventListener('hashchange', go);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const n = sessionStorage.getItem('op-recovered');
    if (!n) return;
    sessionStorage.removeItem('op-recovered');
    toast(`${n} interrupted recording${n === '1' ? ' was' : 's were'} saved to your Inbox`, { action: { label: 'Open', run: () => navigate('inbox') } });
  }, [toast, navigate]);

  useEffect(() => {
    const check = () => {
      const now = new Date();
      if (!settings.reminders.browserNotifications || settings.reminderState.lastNotifiedOn === localISODate(now) || !dailyCheckinDue(settings.reminders, settings.reminderState, now)) return;
      void showSystemNotification('OrthoPortfolio', 'Anything from today worth keeping?');
      void db.settings.put({ key: 'app', value: { ...settings, reminderState: { ...settings.reminderState, lastNotifiedOn: localISODate(now) } } });
    };
    check();
    const id = window.setInterval(check, 60_000);
    return () => window.clearInterval(id);
  }, [settings]);

  // To-do reminders: checked each minute and whenever the app comes back to the front
  useEffect(() => {
    if (!dayList || !settings.reminders.todo) return;
    const check = () => {
      const now = new Date();
      const list = todoReminders(dayList, settings.reminders, settings.reminderState, now);
      if (!list.length) return;
      void Promise.all(list.map((x) => showSystemNotification(x.title, x.body, `todo-${x.id}`))).then((ok) => {
        if (!ok.some(Boolean)) return;
        const on = localISODate(now);
        const before = settings.reminderState.todoShown?.on === on ? settings.reminderState.todoShown.ids : [];
        void updateSettings({ reminderState: { ...settings.reminderState, todoShown: { on, ids: [...before, ...list.map((x) => x.id)] } } });
      });
    };
    check();
    const id = window.setInterval(check, 60_000);
    const seen = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', seen);
    return () => (window.clearInterval(id), document.removeEventListener('visibilitychange', seen));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayList, settings.reminders, settings.reminderState]);

  // The number on the app's icon, where the phone supports it
  useEffect(() => {
    const nav = navigator as unknown as { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    void (due.length ? nav.setAppBadge?.(due.length) : nav.clearAppBadge?.())?.catch(() => undefined);
  }, [due.length]);

  const view = (() => {
    switch (section) {
      case 'inbox': return <InboxView />;
      case 'todo': return <Todo />;
      case 'cases': return <Cases tab={tab} />;
      case 'research': return <Research tab={tab} />;
      case 'portfolio': return <Portfolio tab={tab} />;
      case 'career': return <Career tab={tab} />;
      case 'backup': return <Backup tab={tab} />;
      case 'settings': return <Settings tab={tab} />;
      default: return <Today />;
    }
  })();

  const tone = safe.tone === 'warn' ? 'text-warn' : safe.tone === 'ok' ? 'text-ok' : 'text-muted';
  const Me = (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent text-sm font-bold text-accent-ink">
      {settings.avatar ? <img src={settings.avatar} alt="" className="h-full w-full object-cover" /> : (name.replace(/^(dr|prof)\.?\s+/i, '').match(/\p{L}/u)?.[0] ?? 'Y').toUpperCase()}
    </span>
  );

  return (
    <div className="min-h-dvh md:pl-64">
      <a href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }} className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[80] focus:rounded-xl focus:bg-surface focus:px-4 focus:py-2">
        Skip to content
      </a>

      {/* Laptop and tablet */}
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-64 flex-col gap-1 overflow-y-auto border-r border-line bg-surface px-3 py-4 md:flex">
        <div className="flex items-center gap-2.5 px-2 pb-4">
          <Logo className="h-9 w-9" />
          <span className="text-lg font-bold tracking-tight">OrthoPortfolio</span>
        </div>
        <Button variant="primary" className="mb-2 justify-start" icon={<Mic size={19} />} onClick={() => openCapture()}>Record</Button>
        <button type="button" onClick={() => setSearchOpen(true)} className="mb-3 flex h-11 items-center gap-2.5 rounded-xl border border-line px-3.5 text-muted hover:bg-raised">
          <Search size={17} /> Search
        </button>
        <nav aria-label="Main" className="space-y-1">
          {NAV.map((n) => <Side key={n.id} active={section === n.id} label={n.label} Icon={n.icon} h={n.hue} onClick={() => navigate(n.id)} />)}
          <Side active={section === 'todo'} label="To-do list" count={due.length} Icon={ListTodo} h="task" onClick={() => navigate('todo')} />
          <Side active={section === 'inbox'} label="Inbox" count={inbox} Icon={Inbox} h="note" onClick={() => navigate('inbox')} />
        </nav>
        <div className="mt-auto space-y-2 pt-4">
          <div className="rounded-2xl bg-raised p-2">
            <button type="button" onClick={() => navigate('backup')} className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left text-sm hover:bg-surface">
              <safe.Icon size={20} className={cx('shrink-0', tone, sync.phase === 'working' && 'animate-spin')} />
              <span className="flex-1">{safe.text}</span>
            </button>
            <Button size="sm" className="mt-1.5 w-full" icon={downloading ? <Spinner /> : <Download size={17} />} onClick={download}>Download backup</Button>
          </div>
          <button type="button" onClick={() => navigate('settings')} className={cx('flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-raised', section === 'settings' && 'bg-raised')}>
            {Me}
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{name || 'Your profile'}</span>
              <span className="block text-sm text-muted">Settings</span>
            </span>
          </button>
        </div>
      </aside>

      {/* Phone: top */}
      <div className="no-print sticky top-0 z-30 flex items-center bg-bg/95 pl-3 pr-1.5 pt-[env(safe-area-inset-top)] md:hidden">
        <button type="button" aria-label="Profile and settings" onClick={() => navigate('settings')} className="flex h-14 items-center gap-2.5 pr-2">
          {Me}
        </button>
        <div className="ml-auto flex items-center">
          <TopIcon label="Search" onClick={() => setSearchOpen(true)}><Search size={22} /></TopIcon>
          <TopIcon label={inbox ? `Inbox, ${inbox} to review` : 'Inbox'} onClick={() => navigate('inbox')}>
            <Inbox size={22} />
            {inbox > 0 && <span className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full border-2 border-bg bg-spark" />}
          </TopIcon>
          <TopIcon label={`Backup: ${safe.text}`} onClick={() => navigate('backup')}><safe.Icon size={23} className={cx(tone, sync.phase === 'working' && 'animate-spin')} /></TopIcon>
          <TopIcon label="Download backup" onClick={download}>{downloading ? <Spinner /> : <Download size={22} />}</TopIcon>
        </div>
      </div>

      <main id="main" tabIndex={-1} className="mx-auto max-w-5xl px-4 pb-36 pt-2 outline-none md:px-10 md:pb-16 md:pt-10">
        <Boundary key={section}>
          <Suspense fallback={<div className="py-20 text-center text-muted"><Spinner /></div>}>{view}</Suspense>
        </Boundary>
      </main>

      {/* Phone: bottom */}
      {['cases', 'research', 'portfolio', 'career'].includes(section) && (
        <button type="button" aria-label="Record" onClick={() => openCapture()} className="no-print fixed bottom-[calc(4.9rem+env(safe-area-inset-bottom))] right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-accent text-accent-ink shadow-xl transition active:scale-95 md:hidden">
          <Mic size={24} strokeWidth={2.2} />
        </button>
      )}
      <nav aria-label="Main" className="no-print fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-surface pb-safe md:hidden">
        {NAV.map((n) => {
          const on = section === n.id;
          return (
            <button key={n.id} type="button" onClick={() => (on ? window.scrollTo({ top: 0, behavior: 'smooth' }) : navigate(n.id))} aria-current={on ? 'page' : undefined} style={hue(n.hue)} className={cx('flex h-[4.25rem] flex-col items-center justify-center gap-1 text-[0.75rem]', on ? 'font-bold text-ink' : 'font-medium text-muted')}>
              <span className={cx('flex h-8 w-14 items-center justify-center rounded-full transition-colors', on && 'tile')}><n.icon size={21} strokeWidth={on ? 2.3 : 1.9} /></span>
              {n.label}
            </button>
          );
        })}
      </nav>

      <CaptureSheet />
      <RecordDetail />
      <RecordEditor />
      <SearchOverlay />
    </div>
  );
}

function TopIcon({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" aria-label={label} title={label} onClick={onClick} className="relative flex h-11 w-11 items-center justify-center rounded-xl text-ink active:bg-raised">{children}</button>;
}

function Side({ active, label, Icon, h, onClick, count }: { active: boolean; label: string; Icon: LucideIcon; h: Parameters<typeof hue>[0]; onClick: () => void; count?: number }) {
  return (
    <button type="button" onClick={onClick} aria-current={active ? 'page' : undefined} style={hue(h)} className={cx('flex h-12 w-full items-center gap-3 rounded-xl px-2.5 text-left', active ? 'bg-raised font-bold' : 'font-medium hover:bg-raised/60')}>
      <span className={cx('flex h-8 w-8 items-center justify-center rounded-[0.65rem]', active ? 'tile' : 'text-hue')}><Icon size={19} strokeWidth={2} /></span>
      {label}
      {!!count && <span className="ml-auto min-w-6 rounded-full bg-spark px-1.5 text-center text-sm font-bold text-accent-ink">{count}</span>}
    </button>
  );
}
