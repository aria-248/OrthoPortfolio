import { useEffect, useState } from 'react';
import { PlusSquare, Share, X } from 'lucide-react';
import { useApp } from '@/app/state';
import { nowISO } from '@/lib/util';
import { isFramed, isInstalled, isIOS } from '@/services/platform/host';
import { Logo } from './brand';
import { Button } from './ui';

interface InstallEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
}
let saved: InstallEvent | null = null;
if (typeof window !== 'undefined')
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    saved = e as InstallEvent;
    window.dispatchEvent(new Event('op-can-install'));
  });

export function useInstall(): { can: boolean; ios: boolean; install: () => void } {
  const [, tick] = useState(0);
  useEffect(() => {
    const on = () => tick((n) => n + 1);
    window.addEventListener('op-can-install', on);
    window.addEventListener('appinstalled', on);
    return () => {
      window.removeEventListener('op-can-install', on);
      window.removeEventListener('appinstalled', on);
    };
  }, []);
  const hosted = !__SINGLE__ && !isFramed() && !isInstalled();
  return {
    can: hosted && !!saved,
    ios: hosted && isIOS(),
    install: () => {
      const e = saved;
      saved = null;
      void e?.prompt().then(() => window.dispatchEvent(new Event('op-can-install')));
    },
  };
}

/** Apple's steps, in words that match the buttons */
export function IosSteps() {
  return (
    <ol className="space-y-2">
      <li className="flex gap-3"><Share size={21} className="mt-0.5 shrink-0 text-accent" /><span>Tap the <b>Share</b> button in Safari. If you can’t see it, tap ••• first.</span></li>
      <li className="flex gap-3"><PlusSquare size={21} className="mt-0.5 shrink-0 text-accent" /><span>Scroll down and choose <b>Add to Home Screen</b>, then <b>Add</b>.</span></li>
      <li className="flex gap-3"><Logo className="mt-0.5 h-[21px] w-[21px] shrink-0" /><span>From now on, open OrthoPortfolio from its icon.</span></li>
    </ol>
  );
}

export function InstallCard() {
  const { settings, updateSettings } = useApp();
  const { can, ios, install } = useInstall();
  const [how, setHow] = useState(false);
  if (settings.installHintDismissed || !(can || ios)) return null;
  return (
    <section className="rounded-2xl border border-accent bg-surface p-4">
      <div className="flex items-center gap-3">
        <Logo className="h-10 w-10 shrink-0" />
        <div className="flex-1"><h2 className="font-bold leading-snug">{ios ? 'Add this to your Home Screen' : 'Put OrthoPortfolio on this device'}</h2><p className="text-sm text-muted">{ios ? 'Safari can clear a website’s data. The Home Screen app is safe from that.' : 'It opens like any other app, even without a connection.'}</p></div>
        <button type="button" aria-label="Hide this" className="flex h-11 w-9 shrink-0 items-center justify-center text-muted" onClick={() => void updateSettings({ installHintDismissed: nowISO() })}><X size={19} /></button>
      </div>
      {ios && how ? <div className="mt-3"><IosSteps /><p className="mt-2 text-sm text-muted">The Home Screen app keeps its own records, separate from Safari.</p></div> : <Button size="sm" variant="primary" className="mt-3" onClick={ios ? () => setHow(true) : install}>{ios ? 'Show me how' : 'Install'}</Button>}
    </section>
  );
}
