import { useState } from 'react';
import { ArrowLeft, Cloud, FileUp, Lock, Mic } from 'lucide-react';
import { useApp } from '@/app/state';
import { getSettings, saveSettings } from '@/db/repo';
import { db } from '@/db/db';
import { Logo } from '@/components/brand';
import { InstallCard, IosSteps, useInstall } from '@/components/InstallCard';
import { Button, Field, Input, Segmented, Select, Toggle } from '@/components/ui';
import { LANGUAGES, type Profile } from '@/domain/settings';
import { cx } from '@/lib/util';
import { Connect, RestoreFile } from '@/features/backup/Backup';
import { finishJoining } from '@/features/backup/JoinFromLink';
import { LookPicker } from './Look';
import { loadDemoData } from '@/services/demo';

export function Onboarding() {
  const { settings, toast, updateSettings } = useApp();
  const { ios } = useInstall();
  const [step, setStep] = useState(0);
  const [back, setBack] = useState(false);
  const [drive, setDrive] = useState(false);
  const [p, setP] = useState<Profile>(settings.profile);
  const [lang, setLang] = useState(settings.transcription.language);
  const [demo, setDemo] = useState(false);
  const set = (k: keyof Profile, v: string) => setP((x) => ({ ...x, [k]: v }));

  const joined = async () => {
    // A connected Drive may still be asking for its password; the Backup screen handles that
    if (!(await getSettings()).onboarded && ((await db.settings.get('drive')) || (await db.records.count()))) {
      await finishJoining();
      location.hash = 'backup';
    }
  };
  const finish = async (skip = false) => {
    if (demo && !skip) await loadDemoData();
    await saveSettings({ onboarded: true, ...(skip ? {} : { profile: p, transcription: { ...settings.transcription, language: lang } }) });
    if (skip) toast('You can add your details any time in Settings');
  };

  const text = (k: keyof Profile, label: string, ph = '', auto = 'off') => (
    <Field label={label} htmlFor={`ob-${k}`}><Input id={`ob-${k}`} value={String(p[k])} onChange={(e) => set(k, e.target.value)} placeholder={ph} autoComplete={auto} /></Field>
  );

  const steps = [
    <div key="w" className="space-y-7">
      <Logo className="h-20 w-20" />
      <div>
        <h1 className="text-[2.6rem] font-extrabold leading-[1.02] tracking-tight">Your surgical life, on record.</h1>
        <p className="mt-4 text-lg text-muted">Talk for twenty seconds after a list. It becomes neat entries for operations, clinics, research, teaching and achievements.</p>
      </div>
      {ios && <div className="rounded-3xl border-2 border-accent bg-surface p-5"><h2 className="mb-1 text-lg font-bold">First, add it to your Home Screen</h2><p className="mb-3 text-muted">On an iPhone or iPad the Home Screen app keeps its own records, so start there. Safari can clear a website’s data after a week without a visit.</p><IosSteps /></div>}
      <ul className="space-y-4">
        <li className="flex gap-4"><Mic size={24} className="shrink-0 text-accent" /><span><b>You check everything.</b> Nothing is saved until you confirm it, and unclear details are asked, not guessed.</span></li>
        <li className="flex gap-4"><Lock size={24} className="shrink-0 text-accent" /><span><b>It’s yours.</b> No account. Records stay on your device, with backups to your own Google Drive if you want them.</span></li>
      </ul>
      <p className="rounded-2xl bg-raised p-4"><b>This is not a patient record.</b> Never enter patient names, hospital numbers, phone numbers, addresses or identifiable images.</p>
    </div>,
    <div key="p" className="space-y-5">
      <h2 className="text-3xl font-extrabold tracking-tight">About you</h2>
      <p className="text-muted">Used on your CV and exports. Fill in what you like now and change it any time.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {text('fullName', 'Full name', 'As on your registration', 'name')}
        {text('callMe', 'What should the app call you?', 'e.g. Dr Asha')}
        {text('title', 'Professional title', 'e.g. Senior Resident, Orthopaedics')}
        {text('qualifications', 'Qualifications', 'e.g. MBBS, MS (Orth)')}
        {text('institution', 'Current hospital or institution')}
        {text('position', 'Current position')}
      </div>
    </div>,
    <div key="v" className="space-y-7">
      <h2 className="text-3xl font-extrabold tracking-tight">Make it yours</h2>
      <Segmented label="Light or dark" value={settings.theme} onChange={(theme) => void updateSettings({ theme })} options={[{ value: 'system', label: 'Same as device' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
      <LookPicker />
      <Field label="Language you’ll speak" htmlFor="ob-lang"><Select id="ob-lang" value={lang} onChange={(e) => setLang(e.target.value)}>{LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}</Select></Field>
      <Toggle checked={demo} onChange={setDemo} label="Add demo entries to look around" description="Marked “Demo”, left out of exports, and removed in one tap." />
    </div>,
  ];

  if (back)
    return (
      <div className="mx-auto min-h-dvh max-w-xl space-y-6 px-5 pb-10 pt-[max(2rem,env(safe-area-inset-top))]">
        <Button variant="ghost" icon={<ArrowLeft size={18} />} onClick={() => setBack(false)}>Back</Button>
        <h1 className="text-3xl font-extrabold tracking-tight">Welcome back</h1>
        {!__SINGLE__ && <section className="rounded-3xl border border-line bg-surface p-5"><Cloud size={30} className="mb-2 text-accent" /><h2 className="text-lg font-bold">From Google Drive</h2><p className="mb-4 text-muted">Use the connection code from your other device, or the script address you set up before.</p><Button variant="primary" onClick={() => setDrive(true)}>Connect Google Drive</Button></section>}
        <section className="rounded-3xl border border-line bg-surface p-5"><FileUp size={30} className="mb-2 text-accent" /><h2 className="text-lg font-bold">From a backup file</h2><p className="mb-4 text-muted">A file you downloaded from the app earlier.</p><RestoreFile compact onDone={() => void joined()} /></section>
        {drive && <Connect onClose={() => (setDrive(false), void joined())} />}
      </div>
    );

  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col px-5 pt-[max(1.5rem,env(safe-area-inset-top))]">
      <div className="mb-8 flex gap-1.5" role="img" aria-label={`Step ${step + 1} of ${steps.length}`}>{steps.map((_, i) => <span key={i} className={cx('h-1.5 flex-1 rounded-full', i <= step ? 'bg-accent' : 'bg-line')} />)}</div>
      <div className="anim-in flex-1" key={step}>{steps[step]}{step === 0 && !ios && <div className="mt-6"><InstallCard /></div>}</div>
      <div className="sticky bottom-0 mt-8 flex items-center gap-2 bg-bg pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4">
        {step > 0 ? <Button variant="ghost" size="lg" icon={<ArrowLeft size={18} />} onClick={() => setStep(step - 1)}>Back</Button> : <Button variant="ghost" size="lg" className="!px-3" onClick={() => setBack(true)}>I’ve used this before</Button>}
        <Button variant="primary" size="lg" className="ml-auto" onClick={() => {
          window.scrollTo({ top: 0 });
          if (step < steps.length - 1) setStep(step + 1);
          else void finish();
        }}>{step === 0 ? 'Get started' : step < steps.length - 1 ? 'Continue' : 'Finish'}</Button>
      </div>
      {step === 0 && <button type="button" className="mx-auto mb-6 py-2 text-muted underline underline-offset-2" onClick={() => void finish(true)}>Skip and look around</button>}
    </div>
  );
}
