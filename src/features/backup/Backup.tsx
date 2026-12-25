import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import qrcode from 'qrcode-generator';
import { Check, ClipboardPaste, Copy, Download, ExternalLink, FolderOpen, History, KeyRound, RefreshCw, Smartphone, Unplug, Upload } from 'lucide-react';
import { useApp } from '@/app/state';
import { db, storageErrorMessage } from '@/db/db';
import { Button, ConfirmDialog, Field, Input, Notice, PageHeader, Segmented, Sheet, Spinner, Tabs } from '@/components/ui';
import type { BackupFile } from '@/domain/schemas';
import { cx, formatBytes, formatDate, formatTime } from '@/lib/util';
import { parseBackupText, restoreBackup } from '@/services/backup/backup';
import { agoText, downloadBackup } from '@/services/backup/download';
import { goBackTo, readSnapshot, takeSnapshot } from '@/services/backup/snapshots';
import { saveFile } from '@/services/platform/host';
import { cleanUrl, codeToLink, linkToCode, newKey, scriptFor, type DriveLink } from '@/services/sync/drive';
import { connectDrive, currentLink, disconnectDrive, readDriveVersion, syncNow, unlockDrive, useSync } from '@/services/sync/engine';
import { fillSlots } from '@/services/sync/retention';
import { safety } from '@/services/sync/safety';

export default function Backup({ tab }: { tab?: string }) {
  const { settings, toast } = useApp();
  const sync = useSync();
  const [busy, setBusy] = useState(false);
  const [wizard, setWizard] = useState(tab === 'connect');
  const [other, setOther] = useState(false);
  const [locked, setLocked] = useState(false);
  const safe = safety(sync, settings.backup.lastBackupAt);
  const Icon = safe.Icon;

  const download = (pw?: string) => {
    setBusy(true);
    downloadBackup(pw).then((t) => toast(t), (e: Error) => toast(e.message, { tone: 'danger' })).finally(() => setBusy(false));
  };

  return (
    <div className="space-y-8">
      <PageHeader title="Backup" subtitle="Where your records are kept, and how to get them back." />

      <section className="overflow-hidden rounded-3xl border border-line bg-surface">
        <div className={cx('flex flex-wrap items-center gap-4 p-5', safe.tone === 'warn' ? 'bg-warn/12' : 'bg-ok/12')}>
          <Icon size={44} strokeWidth={1.8} className={cx(safe.tone === 'warn' ? 'text-warn' : safe.tone === 'ok' ? 'text-ok' : 'text-accent', sync.phase === 'working' && 'animate-spin')} />
          <div className="min-w-[12rem] flex-1">
            <p className="text-xl font-bold">{sync.connected ? safe.text : 'Your records are only on this device'}</p>
            <p className="text-muted">{sync.connected ? sync.message || (sync.encrypted ? 'Locked with your password before leaving this device.' : 'Saves by itself a few seconds after each change, while the app is open.') : 'If the phone is lost or its browser data is cleared, they go with it. Connect Google Drive to be safe.'}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 p-5">
          {__SINGLE__ ? (
            <p className="w-full text-muted">Google Drive backup works in the version you host on GitHub, not in this preview. To move your records there, download a backup here and restore it in the hosted app.</p>
          ) : sync.connected ? (
            <>
              <Button variant="primary" icon={sync.phase === 'working' ? <Spinner /> : <RefreshCw size={18} />} disabled={sync.phase === 'working'} onClick={() => void syncNow().then((ok) => ok && toast('Saved to Google Drive'))}>Save now</Button>
              {sync.folderUrl && <a href={sync.folderUrl} target="_blank" rel="noopener noreferrer" className="inline-flex h-11 items-center gap-2 rounded-xl border border-line px-4 font-semibold hover:bg-raised"><FolderOpen size={18} /> Open in Drive</a>}
              <Button icon={<Smartphone size={18} />} onClick={() => setOther(true)}>Add another device</Button>
            </>
          ) : (
            <Button variant="primary" size="lg" onClick={() => setWizard(true)}>Connect Google Drive</Button>
          )}
          <Button icon={busy ? <Spinner /> : <Download size={18} />} disabled={busy} onClick={() => download()}>Download a backup file</Button>
          <Button variant="ghost" icon={<KeyRound size={18} />} onClick={() => setLocked(true)}>With a password</Button>
        </div>
        <p className="border-t border-line px-5 py-3 text-sm text-muted">Last backup file: {settings.backup.lastBackupAt ? agoText(settings.backup.lastBackupAt) : 'none yet'}. It holds everything, including recordings and attachments.</p>
      </section>

      {sync.phase === 'password' && <Unlock />}
      {sync.tooBig.length > 0 && <Notice tone="warn">Too large to send to Drive (30 MB limit): {sync.tooBig.join(', ')}. They are only on this device and in downloaded backup files.</Notice>}

      <Versions />
      <RestoreFile />
      <Storage />
      {sync.connected && <Disconnect />}

      {wizard && <Connect onClose={() => setWizard(false)} />}
      {other && <AnotherDevice onClose={() => setOther(false)} />}
      {locked && <LockedDownload onClose={() => setLocked(false)} onGo={(pw) => (setLocked(false), download(pw))} />}
    </div>
  );
}

/* ---------------- versions ---------------- */

function Versions() {
  const { settings, toast, navigate } = useApp();
  const sync = useSync();
  const [from, setFrom] = useState<'drive' | 'device'>(sync.connected ? 'drive' : 'device');
  const local = useLiveQuery(async () => (await db.snapshots.orderBy('t').reverse().toArray()).map((s) => ({ id: s.id, t: s.t, n: s.count, d: s.reason === 'before-restore' ? 'Before going back' : '', b: s.size })), []) ?? [];
  const [ask, setAsk] = useState<{ id: string; t: number; n: number } | null>(null);
  const [working, setWorking] = useState('');
  const [all, setAll] = useState(false);
  useEffect(() => setFrom(sync.connected ? 'drive' : 'device'), [sync.connected]);
  useEffect(() => void takeSnapshot('auto').catch(() => undefined), []);
  const list = from === 'drive' ? sync.versions : local;
  const slots = fillSlots(list, Date.now());
  const read = (id: string) => (from === 'drive' ? readDriveVersion(id) : readSnapshot(id));
  const when = (t: number) => {
    const iso = new Date(t).toISOString();
    return `${formatDate(iso, settings.dateFormat)}, ${formatTime(iso, settings.timeFormat)}`;
  };
  const run = async (id: string, f: () => Promise<void>) => {
    setWorking(id);
    try {
      await f();
    } catch (e) {
      toast((e as Error).message, { tone: 'danger' });
    }
    setWorking('');
  };
  const save = (v: { id: string; t: number }) => run(v.id, async () => {
    const d = new Date(v.t);
    await saveFile(`OrthoPortfolio ${d.toISOString().slice(0, 16).replace('T', ' ').replace(':', '-')}.json`, await read(v.id), 'application/json');
  });
  const row = (key: string, label: string, v: { id: string; t: number; n: number; d: string } | null, empty = 'Not yet') => (
    <li key={key} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
      <span className="w-32 font-semibold">{label}</span>
      {v ? (
        <>
          <span className="min-w-[10rem] flex-1 text-muted">{when(v.t)} · {v.n} entries{v.d ? ` · ${v.d}` : ''}</span>
          <span className="flex">
            <Button size="sm" variant="ghost" aria-label={`File of the version from ${when(v.t)}`} icon={working === v.id ? <Spinner /> : <Download size={17} />} onClick={() => void save(v)}>File</Button>
            <Button size="sm" variant="ghost" aria-label={`Go back to the version from ${when(v.t)}`} icon={<History size={17} />} onClick={() => setAsk(v)}>Go back</Button>
          </span>
        </>
      ) : <span className="flex-1 text-muted">{empty}</span>}
    </li>
  );
  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-xl font-bold">Earlier versions</h2><p className="text-muted">Each row is how your records stood at that time.</p></div>
        {sync.connected && <Segmented label="Where" value={from} onChange={setFrom} options={[{ value: 'drive', label: 'Google Drive' }, { value: 'device', label: 'This device' }]} />}
      </div>
      <ul className="divide-y divide-line rounded-3xl border border-line bg-surface">
        {slots.map((s, i) => row(s.id, s.label, s.version, i === 0 ? 'Saved after your first entry' : 'Not old enough yet'))}
        {all && [...list].sort((a, b) => b.t - a.t).filter((v) => !slots.some((s) => s.version?.id === v.id)).map((v) => row(v.id, agoText(new Date(v.t).toISOString()), v))}
      </ul>
      {list.length > new Set(slots.map((s) => s.version?.id).filter(Boolean)).size && <Button variant="ghost" size="sm" className="mt-2" onClick={() => setAll((a) => !a)}>{all ? 'Show fewer' : `Show all ${list.length} kept`}</Button>}
      <ConfirmDialog
        open={!!ask}
        title={ask ? `Go back to ${when(ask.t)}?` : ''}
        confirmLabel={working ? 'Working…' : 'Go back'}
        onCancel={() => setAsk(null)}
        onConfirm={() => ask && !working && void run(ask.id, async () => {
          const sum = await goBackTo(await read(ask.id));
          setAsk(null);
          void syncNow();
          toast(`${sum.changedBack} changed back, ${sum.movedToTrash} moved to Trash`, { action: { label: 'See Trash', run: () => navigate('settings-data') } });
        })}
        body={<><p>Entries return to how they were then. Anything added since moves to Trash, and voice notes stay.</p><p className="mt-2">Today’s state is saved first, so you can undo this from the same list.</p></>}
      />
    </section>
  );
}

/* ---------------- restore from a file ---------------- */

export function RestoreFile({ onDone, compact }: { onDone?: () => void; compact?: boolean }) {
  const { settings, toast } = useApp();
  const [file, setFile] = useState<{ text: string; needsPw?: boolean; backup?: BackupFile; errors?: string[] } | null>(null);
  const [pw, setPw] = useState('');
  const [chosen, setMode] = useState<'merge' | 'replace'>('merge');
  const [busy, setBusy] = useState(false);
  const open = async (text: string, password?: string) => {
    const r = await parseBackupText(text, password);
    setFile(r.kind === 'ok' ? { text, backup: r.backup } : r.kind === 'needs-password' ? { text, needsPw: true } : { text, needsPw: !!password, errors: r.errors });
  };
  const go = async () => {
    setBusy(true);
    try {
      // On an empty device take everything exactly, including the profile and look
      const empty = !(await db.records.count()) && !(await db.notes.count());
      const mode = empty ? 'replace' : chosen;
      if (mode === 'replace') await takeSnapshot('before-restore').catch(() => undefined);
      const s = await restoreBackup(file!.backup!, mode);
      toast(mode === 'merge' ? `${s.added} added, ${s.updated} updated, ${s.duplicatesSkipped} already here` : `${s.added} entries and ${s.notes} notes restored`);
      setFile(null);
      onDone?.();
    } catch (e) {
      toast(storageErrorMessage(e), { tone: 'danger' });
    }
    setBusy(false);
  };
  const c = file?.backup?.counts;
  return (
    <section>
      {!compact && <><h2 className="text-xl font-bold">Restore from a file</h2><p className="mb-3 text-muted">Use a backup file you downloaded, or any version from the Drive folder.</p></>}
      <label className="inline-flex h-12 cursor-pointer items-center gap-2 rounded-xl border border-line bg-surface px-4 font-semibold hover:bg-raised focus-within:ring-2 focus-within:ring-accent">
        <Upload size={19} /> Choose a backup file
        <input type="file" accept=".json,application/json" className="sr-only" onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void f.text().then((t) => open(t));
        }} />
      </label>
      {file?.needsPw && !file.backup && (
        <form className="mt-3 flex max-w-md gap-2" onSubmit={(e) => (e.preventDefault(), void open(file.text, pw))}>
          <Input type="password" aria-label="Backup password" autoComplete="off" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Backup password" />
          <Button type="submit">Unlock</Button>
        </form>
      )}
      {file?.errors && <Notice tone="danger" className="mt-3"><p className="font-semibold">This file can’t be used, and nothing was changed.</p>{file.errors.map((e) => <p key={e}>{e}</p>)}</Notice>}
      {c && (
        <div className="mt-3 space-y-4 rounded-3xl border border-line bg-surface p-5">
          <p><b>Checked and complete.</b> Saved {formatDate(file!.backup!.exportedAt, settings.dateFormat)}: {c.records} entries, {c.notes} notes, {c.audio} recordings, {c.files} files.</p>
          {!compact && <Segmented label="How to restore" value={chosen} onChange={setMode} options={[{ value: 'merge', label: 'Add to what’s here' }, { value: 'replace', label: 'Replace everything' }]} />}
          <p className="text-muted">{chosen === 'merge' ? 'Brings in what is missing and keeps the later copy of anything edited in both.' : 'Removes everything on this device first, then restores the file exactly.'}</p>
          <div className="flex gap-2">
            <Button variant={chosen === 'replace' ? 'danger' : 'primary'} disabled={busy} icon={busy ? <Spinner /> : undefined} onClick={() => void go()}>{chosen === 'merge' ? 'Bring them in' : 'Replace everything'}</Button>
            <Button onClick={() => setFile(null)}>Cancel</Button>
          </div>
        </div>
      )}
    </section>
  );
}

/* ---------------- connecting ---------------- */

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-4">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent font-bold text-accent-ink">{n}</span>
      <div className="flex-1 space-y-2 pb-2 pt-1"><h3 className="text-lg font-bold leading-snug">{title}</h3>{children}</div>
    </li>
  );
}

export function Connect({ onClose }: { onClose: () => void }) {
  const { toast } = useApp();
  const [tab, setTab] = useState<'new' | 'code'>('new');
  // Survives closing the sheet or the app being reloaded half-way through
  const [key] = useState(() => {
    try {
      const k = localStorage.getItem('op-drive-draft') || newKey();
      localStorage.setItem('op-drive-draft', k);
      return k;
    } catch {
      return newKey();
    }
  });
  const [url, setUrl] = useState('');
  const [code, setCode] = useState('');
  const [lost, setLost] = useState(false);
  const [oldKey, setOldKey] = useState('');
  const [usePw, setUsePw] = useState(false);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [copied, setCopied] = useState(false);
  const [showScript, setShowScript] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const usedKey = /['"]([^'"]+)['"]/.exec(oldKey)?.[1] ?? oldKey.trim();
  const byKey = tab === 'code' && lost;
  const link: DriveLink | null = byKey ? (cleanUrl(url) && usedKey ? { url: cleanUrl(url)!, key: usedKey } : null) : tab === 'code' ? codeToLink(code) : cleanUrl(url) ? { url: cleanUrl(url)!, key } : null;

  const go = async () => {
    if (!link) return setError(tab === 'code' && !byKey ? 'That isn’t a connection code. It starts with OP1.' : 'That isn’t the right address. It starts with https://script.google.com/macros/s/ and ends with /exec');
    if (usePw && (pw.length < 8 || pw !== pw2)) return setError(pw.length < 8 ? 'Use at least 8 characters for the password.' : 'The two passwords are different.');
    setBusy(true);
    setError('');
    try {
      await connectDrive(link, usePw ? pw : undefined);
      try {
        localStorage.removeItem('op-drive-draft');
      } catch {
        /* fine */
      }
      toast('Google Drive is connected');
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  return (
    <Sheet open wide onClose={onClose} title="Connect Google Drive" footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy || !(byKey ? url && oldKey : tab === 'code' ? code : url).trim()} icon={busy ? <Spinner /> : undefined} onClick={() => void go()}>{busy ? 'Connecting…' : 'Connect'}</Button></>}>
      <Tabs label="How to connect" value={tab} onChange={setTab} tabs={[{ value: 'new', label: 'First device' }, { value: 'code', label: 'I have a connection code' }]} />
      {tab === 'code' ? (
        <div className="space-y-4">
          {lost ? (
            <>
              <p>Everything is still in your Google Drive. Your script holds the two things this device needs.</p>
              <ol className="list-decimal space-y-2 pl-5">
                <li><a href="https://script.google.com/home" target="_blank" rel="noopener noreferrer" className="font-semibold text-accent underline underline-offset-2">Open your Apps Script projects</a> and choose the one you made for this app.</li>
                <li>Copy the line near the top that starts with <b>var KEY</b>.</li>
                <li>Press <b>Deploy → Manage deployments</b> and copy the <b>Web app URL</b>.</li>
              </ol>
              <Field label="The var KEY line" htmlFor="dc-key"><Input id="dc-key" value={oldKey} onChange={(e) => setOldKey(e.target.value)} autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder="var KEY = '…'" /></Field>
              <Field label="Web app URL" htmlFor="dc-url"><Input id="dc-url" type="url" inputMode="url" autoComplete="off" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://script.google.com/macros/s/…/exec" /></Field>
            </>
          ) : (
            <>
              <p>On the device that is already connected, open <b>Backup → Add another device</b> and copy the code. Send it to yourself, then paste it here.</p>
              <Field label="Connection code" htmlFor="dc-code"><Input id="dc-code" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder="OP1.…" /></Field>
              <Button icon={<ClipboardPaste size={18} />} onClick={() => void navigator.clipboard?.readText?.().then(setCode).catch(() => toast('Press and hold in the box, then choose Paste.'))}>Paste</Button>
            </>
          )}
          <button type="button" className="py-2 text-left font-medium text-accent underline underline-offset-2" onClick={() => (setLost((x) => !x), setError(''))}>{lost ? 'I have a connection code' : 'My other device is gone'}</button>
        </div>
      ) : (
        <>
          <p className="mb-5 text-muted">You do this once, and it takes about five minutes. A laptop is easiest. It puts a small script in your own Google account that saves backups in your own Drive. No other company is involved.</p>
          <ol className="space-y-5">
            <Step n={1} title="Copy the script">
              <Button variant="primary" icon={copied ? <Check size={18} /> : <Copy size={18} />} onClick={() => void copy(scriptFor(key)).then((ok) => (ok ? setCopied(true) : setShowScript(true)))}>{copied ? 'Copied' : 'Copy the script'}</Button>
              <button type="button" className="ml-3 text-sm font-medium text-accent underline underline-offset-2" onClick={() => setShowScript((s) => !s)}>{showScript ? 'Hide it' : 'Show it'}</button>
              {showScript && <textarea readOnly aria-label="The script" value={scriptFor(key)} onFocus={(e) => e.target.select()} className="mt-2 h-48 w-full rounded-xl border border-line bg-raised p-3 font-mono !text-xs" />}
            </Step>
            <Step n={2} title="Paste it into Google Apps Script">
              <p><a href="https://script.google.com/home/projects/create" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-accent underline underline-offset-2">Open a new Apps Script project <ExternalLink size={15} /></a> with the Google account whose Drive you want to use. Delete what is in the editor, paste, and press the Save icon.</p>
            </Step>
            <Step n={3} title="Switch it on">
              <p>Press <b>Deploy → New deployment</b>. Beside “Select type”, press the cog and choose <b>Web app</b>. Then set:</p>
              <ul className="list-disc pl-5"><li>Execute as: <b>Me</b></li><li>Who has access: <b>Anyone</b></li></ul>
              <p>Press <b>Deploy</b>, then <b>Authorize access</b>. Google warns that it hasn’t checked this app, because you just made it: choose <b>Advanced</b>, then <b>Go to … (unsafe)</b>, then <b>Allow</b>.</p>
              <p className="text-sm text-muted">Google’s permission covers your whole Drive, but the script only touches the folder it creates. “Anyone” means the app can reach it without signing in. It answers only to the secret key inside the script, so don’t share the script or its address.</p>
            </Step>
            <Step n={4} title="Paste the Web app URL here">
              <Input aria-label="Web app URL" type="url" inputMode="url" autoComplete="off" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://script.google.com/macros/s/…/exec" />
            </Step>
          </ol>
          <div className="mt-6 rounded-2xl bg-raised p-4">
            <label className="flex cursor-pointer items-start gap-3"><input type="checkbox" className="mt-1 h-5 w-5 accent-[rgb(var(--accent))]" checked={usePw} onChange={(e) => setUsePw(e.target.checked)} /><span><b>Lock the backups with a password</b><span className="block text-muted">Then nobody can read them in Drive, including Google. If you forget the password, nobody can recover them, including you.</span></span></label>
            {usePw && <div className="mt-3 grid gap-2 sm:grid-cols-2"><Input type="password" aria-label="Password" autoComplete="new-password" placeholder="At least 8 characters" value={pw} onChange={(e) => setPw(e.target.value)} /><Input type="password" aria-label="Password again" autoComplete="new-password" placeholder="Again" value={pw2} onChange={(e) => setPw2(e.target.value)} /></div>}
          </div>
        </>
      )}
      {error && <Notice tone="danger" className="mt-5"><p role="alert">{error}</p></Notice>}
    </Sheet>
  );
}

function AnotherDevice({ onClose }: { onClose: () => void }) {
  const { toast } = useApp();
  const [code, setCode] = useState('');
  useEffect(() => void currentLink().then((l) => l && setCode(linkToCode(l))), []);
  const address = `${location.origin}${location.pathname}#connect-${code}`;
  const svg = useMemo(() => {
    if (!code) return '';
    const q = qrcode(0, 'L');
    q.addData(address);
    q.make();
    return q.createSvgTag({ cellSize: 4, margin: 16, scalable: true });
  }, [code, address]);
  return (
    <Sheet open onClose={onClose} title="Add another device">
      <div className="space-y-6">
        <section>
          <h3 className="text-lg font-bold">Android phone or tablet</h3>
          <p className="mb-3 text-muted">Point its camera at this square and open the link.</p>
          <div className="mx-auto w-64 max-w-full overflow-hidden rounded-2xl bg-white" role="img" aria-label="QR code that opens the app with this connection" dangerouslySetInnerHTML={{ __html: svg }} />
        </section>
        <section>
          <h3 className="text-lg font-bold">iPhone, iPad or a computer</h3>
          <ol className="mb-3 list-decimal space-y-1 pl-5">
            <li>Open the app’s address there: <span className="break-all font-medium">{location.origin}{location.pathname}</span></li>
            <li>On an iPhone or iPad, add it to the Home Screen first and open it from there.</li>
            <li>Choose <b>I’ve used this before</b>, or <b>Backup → Connect Google Drive</b>, and paste this code.</li>
          </ol>
          <Button variant="primary" icon={<Copy size={18} />} onClick={() => void copy(code).then((ok) => toast(ok ? 'Code copied' : 'Select the code below and copy it'))}>Copy the connection code</Button>
          <p className="mt-3 select-all break-all rounded-xl bg-raised p-3 font-mono text-xs">{code}</p>
        </section>
        <Notice tone="warn">Anyone with this code can read and add to your backups. Send it only to yourself, and delete the message afterwards.</Notice>
      </div>
    </Sheet>
  );
}

function Unlock() {
  const { toast } = useApp();
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <form className="rounded-3xl border-2 border-warn bg-surface p-5" onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true);
      const ok = await unlockDrive(pw).catch(() => false);
      setBusy(false);
      toast(ok ? 'Unlocked. Your records are here.' : 'That password didn’t open the backups.', ok ? undefined : { tone: 'danger' });
    }}>
      <h2 className="text-lg font-bold">Enter your backup password</h2>
      <p className="mb-3 text-muted">The backups in Drive were locked on another device.</p>
      <div className="flex max-w-md gap-2"><Input type="password" aria-label="Backup password" value={pw} onChange={(e) => setPw(e.target.value)} /><Button type="submit" variant="primary" disabled={busy || !pw}>{busy ? <Spinner /> : 'Unlock'}</Button></div>
    </form>
  );
}

function LockedDownload({ onClose, onGo }: { onClose: () => void; onGo: (pw: string) => void }) {
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const bad = a.length < 8 ? 'At least 8 characters.' : a !== b ? 'The two passwords are different.' : '';
  return (
    <ConfirmDialog open title="Lock this file with a password" confirmLabel="Download" onCancel={onClose} onConfirm={() => !bad && onGo(a)} body="If you forget it, nobody can open the file, including you.">
      <div className="mt-4 space-y-2">
        <Input type="password" aria-label="Password" autoComplete="new-password" placeholder="Password" value={a} onChange={(e) => setA(e.target.value)} />
        <Input type="password" aria-label="Password again" autoComplete="new-password" placeholder="Again" value={b} onChange={(e) => setB(e.target.value)} />
        <p className="min-h-5 text-sm text-muted">{a ? bad : ''}</p>
      </div>
    </ConfirmDialog>
  );
}

function Disconnect() {
  const { toast } = useApp();
  const [ask, setAsk] = useState(false);
  return (
    <section>
      <Button variant="ghost" icon={<Unplug size={18} />} onClick={() => setAsk(true)}>Disconnect this device from Google Drive</Button>
      <ConfirmDialog open={ask} title="Disconnect from Google Drive?" confirmLabel="Disconnect" onCancel={() => setAsk(false)} onConfirm={() => void disconnectDrive().then(() => (setAsk(false), toast('Disconnected')))} body="This device keeps its records and Drive keeps its backups, but new changes here stop being saved to Drive. If a device was lost, delete the deployment in Apps Script as well, then connect again with a new script." />
    </section>
  );
}

function Storage() {
  const { toast } = useApp();
  const [est, setEst] = useState<{ usage?: number; quota?: number }>({});
  const [kept, setKept] = useState<boolean | null>(null);
  useEffect(() => {
    void navigator.storage?.estimate?.().then(setEst).catch(() => undefined);
    void navigator.storage?.persisted?.().then(setKept).catch(() => undefined);
  }, []);
  return (
    <section>
      <h2 className="text-xl font-bold">On this device</h2>
      <p className="mt-1 text-muted">
        {est.usage !== undefined && <>Using {formatBytes(est.usage)}{est.quota ? ` of about ${formatBytes(est.quota)}` : ''}. </>}
        {kept ? 'The browser has agreed not to clear this data to make room. You can still clear it yourself, so keep a backup.' : 'The browser may clear this data if the device runs low on space.'}
        {kept === false && <button type="button" className="ml-1 font-medium text-accent underline underline-offset-2" onClick={() => void navigator.storage.persist().then((ok) => (setKept(ok), toast(ok ? 'The browser agreed to keep it' : 'Not yet. Installing the app usually helps.')))}>Ask it to keep this data</button>}
      </p>
    </section>
  );
}
