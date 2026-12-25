import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Check, FileAudio, Inbox, Keyboard, Lock, Mic, Pause, Play, RotateCcw, ShieldAlert, Square, Wand2, X } from 'lucide-react';
import { useApp } from '@/app/state';
import { db, storageErrorMessage } from '@/db/db';
import { Button, ConfirmDialog, IconButton, Notice, Pill, Spinner, Textarea } from '@/components/ui';
import { MODULES } from '@/domain/modules';
import type { Draft, VoiceNote } from '@/domain/types';
import { cx, formatDate, formatDuration, localISODate, nowISO, parseLocalDate, uid } from '@/lib/util';
import { buildContext, extractionProvider, rulesProvider } from '@/services/extraction';
import { commitDrafts } from '@/services/extraction/commit';
import { applyVocabulary, type Correction } from '@/services/extraction/vocabulary';
import { canRecordAudio, isAndroid, isInstalled, isIOS } from '@/services/platform/host';
import { scanForIdentifiers } from '@/services/privacy';
import { persistAudio, Recorder, RecorderError } from '@/services/recorder';
import { providerById, resolveProvider, type LiveSession, type TranscriptionProvider } from '@/services/transcription/providers';
import { Review } from './Review';

/** Phones give the microphone to one listener at a time: either live words, or a recording. */
const onPhone = () => isIOS() || isAndroid();

type Stage = 'ready' | 'recording' | 'transcribing' | 'transcript' | 'organising' | 'review' | 'done';

export function CaptureSheet() {
  const { capture } = useApp();
  if (!capture) return null;
  return <CaptureInner key={capture.noteId ?? (capture.mode ?? 'new') + (capture.text ?? '')} />;
}

function CaptureInner() {
  const { capture, closeCapture, settings, updateSettings, toast, openRecord, navigate } = useApp();
  const req = capture!;
  const [stage, setStage] = useState<Stage>(req.noteId ? 'transcript' : req.mode === 'type' ? 'transcript' : 'ready');
  const [note, setNote] = useState<VoiceNote | null>(null);
  const [transcript, setTranscript] = useState(req.text ?? '');
  const [partial, setPartial] = useState('');
  const [corrections, setCorrections] = useState<Correction[]>([]);
  const [rawBeforeVocab, setRawBeforeVocab] = useState<string | null>(null);
  const [provider, setProvider] = useState<TranscriptionProvider | null>(null);
  const [consentFor, setConsentFor] = useState<TranscriptionProvider | null>(null);
  const [askConsent, setAskConsent] = useState(false);
  /** Which speech engine to use is known. Until then the microphone waits, or it would record with no engine */
  const [known, setKnown] = useState(false);
  const [silent, setSilent] = useState(false);
  /** Set when the person chose to keep sound only, so nothing else is a surprise */
  const [soundOnly, setSoundOnly] = useState(false);
  const [error, setError] = useState<{ text: string; kind?: string } | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [level, setLevel] = useState(0);
  const [paused, setPaused] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [unmatched, setUnmatched] = useState<string[]>([]);
  const [failures, setFailures] = useState<Record<string, string[]>>({});
  const [saved, setSaved] = useState<{ created: number; updated: number; ids: string[] }>({ created: 0, updated: 0, ids: [] });
  const [confirmCancel, setConfirmCancel] = useState(false);
  const recorder = useRef<Recorder | null>(null);
  const live = useRef<LiveSession | null>(null);
  const liveText = useRef('');
  const timer = useRef<number | null>(null);
  const startedAt = useRef(0);
  const pausedMs = useRef(0);
  const pauseAt = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const recordingDate = note ? localISODate(new Date(note.createdAt)) : localISODate();

  /* ---------- load an existing note ---------- */
  useEffect(() => {
    if (!req.noteId) return;
    void (async () => {
      const n = await db.notes.get(req.noteId!);
      if (!n) return;
      setNote(n);
      setTranscript(n.transcript);
      if (n.audioId) {
        const a = await db.audio.get(n.audioId);
        if (a) setAudioUrl(URL.createObjectURL(a.blob));
      }
      if (n.pendingDrafts?.length) {
        setDrafts(n.pendingDrafts.map((d) => ({ ...d, decision: d.decision === 'rejected' ? 'rejected' : 'accepted' })));
        setStage('review');
      }
    })();
  }, [req.noteId]);

  useEffect(() => {
    void resolveProvider(settings)
      .then(({ provider: p, needsConsent }) => {
        setProvider(p);
        setConsentFor(needsConsent);
      })
      .catch(() => setProvider(providerById('manual') ?? null))
      .finally(() => setKnown(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.transcription.providerId, settings.consents]);

  useEffect(() => () => {
    if (timer.current) window.clearInterval(timer.current);
    if (audioUrl) URL.revokeObjectURL(audioUrl);
  }, [audioUrl]);

  const noEngine = known && provider?.mode === 'manual' && !consentFor;

  /* ---------- helpers ---------- */

  const pausedRef = useRef(false);
  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);
  const tick = () => {
    const now = performance.now();
    const p = pausedRef.current ? now - pauseAt.current : 0;
    setElapsed(recorder.current ? recorder.current.elapsed() : (now - startedAt.current - pausedMs.current - p) / 1000);
    setLevel(recorder.current?.level() ?? (partial ? 0.35 + Math.random() * 0.3 : 0.08));
  };

  const saveNote = useCallback(
    async (patch: Partial<VoiceNote>): Promise<VoiceNote> => {
      const base: VoiceNote = note ?? {
        id: uid(),
        createdAt: nowISO(),
        updatedAt: nowISO(),
        transcript: '',
        status: 'unprocessed',
        tags: [],
        createdRecordIds: [],
        kind: 'voice',
      };
      const next = { ...base, ...patch, updatedAt: nowISO() };
      await db.notes.put(next);
      setNote(next);
      return next;
    },
    [note],
  );

  const applyVocab = async (text: string) => {
    const vocab = await db.vocabulary.toArray();
    const r = applyVocabulary(text, vocab);
    setCorrections(r.corrections);
    setRawBeforeVocab(r.corrections.length ? text : null);
    return r.text;
  };

  /* ---------- recording ---------- */

  const begin = (p: TranscriptionProvider | null) => {
    setError(null);
    liveText.current = transcript ? transcript + ' ' : '';
    // Live engines must start synchronously inside the click
    if (p?.mode === 'live' && p.startLive) {
      live.current = p.startLive(settings.transcription.language, {
        onPartial: setPartial,
        onFinal: (t) => {
          liveText.current += t;
          setTranscript(liveText.current.replace(/^\s+/, ''));
          setPartial('');
        },
        onEnd: () => setPartial(''),
        onError: (msg) => setError({ text: msg, kind: 'transcription' }),
      });
    }
    startedAt.current = performance.now();
    pausedMs.current = 0;
    setPaused(false);
    setStage('recording');
    timer.current = window.setInterval(tick, 120);
    if (canRecordAudio() && !(live.current && p?.id === 'web-speech' && onPhone())) {
      const rec = new Recorder();
      rec.onInterrupted = () => void stopRef.current();
      rec.onStorageError = (m) => setError({ text: m, kind: 'storage' });
      recorder.current = rec;
      rec.start().catch((e: RecorderError) => {
        recorder.current = null;
        if (live.current) {
          setError({ text: `${e.message} Your words are still being transcribed, but no audio will be kept.`, kind: 'audio-soft' });
          return;
        }
        stopTimer();
        setStage('ready');
        setError({ text: e.message, kind: e.kind });
      });
    } else if (!live.current) {
      stopTimer();
      setStage('ready');
      setError({ text: 'Audio recording is not available in this browser or view.', kind: 'unsupported' });
    }
  };

  const stopTimer = () => {
    if (timer.current) window.clearInterval(timer.current);
    timer.current = null;
  };

  /** Every phone keyboard has a microphone key that types what you say. Works where the browser's own speech service does not */
  const useKeyboard = () => {
    stopTimer();
    void live.current?.stop().catch(() => undefined);
    live.current = null;
    setPartial('');
    setSilent(false);
    // Focus inside the tap, or an iPhone will not open its keyboard
    flushSync(() => {
      setError(null);
      setStage('transcript');
    });
    document.getElementById('op-transcript')?.focus();
  };

  const onMic = () => {
    if (consentFor && !settings.consents[consentFor.id] && !provider?.startLive && provider?.id === 'manual') {
      setAskConsent(true);
      return;
    }
    // No speech engine here. Never fall back to "type it up later" without being asked to
    if (noEngine && onPhone()) return useKeyboard();
    begin(provider);
  };

  // Listening, but no words are arriving: say so early, while little has been said
  const heard = Boolean(transcript || partial);
  useEffect(() => {
    if (stage !== 'recording' || paused || heard || provider?.mode !== 'live') return setSilent(false);
    const t = window.setTimeout(() => setSilent(true), 9000);
    return () => window.clearTimeout(t);
  }, [stage, paused, heard, provider]);

  const togglePause = () => {
    if (!paused) {
      recorder.current?.pause();
      void live.current?.stop();
      live.current = null;
      pauseAt.current = performance.now();
      setPaused(true);
    } else {
      recorder.current?.resume();
      pausedMs.current += performance.now() - pauseAt.current;
      if (provider?.mode === 'live' && provider.startLive) {
        live.current = provider.startLive(settings.transcription.language, {
          onPartial: setPartial,
          onFinal: (t) => {
            liveText.current += t;
            setTranscript(liveText.current.replace(/^\s+/, ''));
            setPartial('');
          },
          onEnd: () => setPartial(''),
          onError: (msg) => setError({ text: msg, kind: 'transcription' }),
        });
      }
      setPaused(false);
    }
  };

  const stopRef = useRef<() => Promise<void>>(async () => {});
  const stop = async () => {
    stopTimer();
    setStage('transcribing');
    try {
      await live.current?.stop();
    } catch {
      /* ignore */
    }
    live.current = null;
    setPartial('');
    let audio: { blob: Blob; mime: string; duration: number } | null = null;
    const rec = recorder.current;
    if (rec) {
      try {
        audio = await rec.stop();
      } catch (e) {
        setError({ text: `Recording failed: ${(e as Error).message}`, kind: 'failed' });
      }
    }
    recorder.current = null;
    const text = liveText.current.trim();
    try {
      let n = await saveNote({
        kind: 'voice',
        duration: audio?.duration ?? elapsed,
        transcript: text,
        rawTranscript: text,
        transcriptionProvider: provider?.id,
        transcriptionLocation: provider?.mode === 'manual' ? 'manual' : provider?.location,
        status: text ? 'transcribed' : 'unprocessed',
      });
      if (audio && audio.blob.size > 0 && rec) {
        const audioId = await persistAudio(n.id, audio.blob, audio.mime, rec.sessionId);
        n = await saveNoteDirect(n, { audioId });
        setAudioUrl(URL.createObjectURL(audio.blob));
        if (!text && provider?.mode === 'file' && provider.transcribeFile) {
          try {
            const t = await provider.transcribeFile(audio.blob, settings);
            await saveNoteDirect(n, { transcript: t, rawTranscript: t, status: 'transcribed' });
            setTranscript(await applyVocab(t));
          } catch (e) {
            setError({ text: `${(e as Error).message} You can type or correct the transcript while listening back.`, kind: 'transcription' });
          }
        }
      }
      if (text) setTranscript(await applyVocab(text));
    } catch (e) {
      setError({ text: storageErrorMessage(e), kind: 'storage' });
    }
    setStage('transcript');
  };

  async function saveNoteDirect(n: VoiceNote, patch: Partial<VoiceNote>): Promise<VoiceNote> {
    const next = { ...n, ...patch, updatedAt: nowISO() };
    await db.notes.put(next);
    setNote(next);
    return next;
  }

  stopRef.current = stop;

  // Keep the screen on, or the phone would sleep and stop the recording
  useEffect(() => {
    if (stage !== 'recording') return;
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
    void nav.wakeLock?.request('screen').then((l) => (lock = l)).catch(() => undefined);
    return () => void lock?.release().catch(() => undefined);
  }, [stage]);

  const cancel = async () => {
    stopTimer();
    await live.current?.stop().catch(() => {});
    live.current = null;
    await recorder.current?.cancel();
    recorder.current = null;
    closeCapture();
  };

  /* ---------- upload ---------- */

  const onUpload = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setStage('transcribing');
    try {
      const n = await saveNote({ kind: 'upload', comments: `Uploaded: ${file.name}`, status: 'unprocessed' });
      const audioId = await persistAudio(n.id, file, file.type || 'audio/webm');
      const n2 = await saveNoteDirect(n, { audioId });
      setAudioUrl(URL.createObjectURL(file));
      const p = (await resolveProvider(settings)).provider;
      if (p.mode === 'file' && p.transcribeFile) {
        try {
          const t = await p.transcribeFile(file, settings);
          await saveNoteDirect(n2, { transcript: t, rawTranscript: t, status: 'transcribed', transcriptionProvider: p.id, transcriptionLocation: p.location });
          setTranscript(await applyVocab(t));
        } catch (e) {
          setError({ text: `${(e as Error).message} Listen back and type the key points below.`, kind: 'transcription' });
        }
      }
    } catch (e) {
      setError({ text: storageErrorMessage(e), kind: 'storage' });
    }
    setStage('transcript');
  };

  /* ---------- organise ---------- */

  const organise = async () => {
    const text = transcript.trim();
    if (!text) return;
    setStage('organising');
    setFailures({});
    try {
      const n = await saveNote({ transcript: text, rawTranscript: note?.rawTranscript ?? text, kind: note?.kind ?? (req.mode === 'type' ? 'typed' : 'voice') });
      const ctx = await buildContext(parseLocalDate(localISODate(new Date(n.createdAt))) ?? new Date());
      let result;
      const useCloud = settings.extraction.providerId === 'claude' && settings.consents['claude-extraction'];
      try {
        result = await extractionProvider(useCloud ? 'claude' : 'rules').extract(text, ctx);
      } catch (e) {
        toast(`${(e as Error).message} Used on-device rules instead.`);
        result = await rulesProvider.extract(text, ctx);
      }
      const ds = result.drafts.map((d) => ({ ...d, decision: 'accepted' as const }));
      setDrafts(ds);
      setUnmatched(result.unmatched);
      await saveNoteDirect(n, { status: 'awaiting_review', pendingDrafts: ds });
      setStage('review');
    } catch (e) {
      setError({ text: `Could not organise this note: ${(e as Error).message}. Your note is saved in the Inbox.`, kind: 'parse' });
      setStage('transcript');
    }
  };

  const saveToInbox = async () => {
    try {
      const text = transcript.trim();
      await saveNote({
        transcript: text,
        rawTranscript: note?.rawTranscript ?? text,
        kind: note?.kind ?? (req.mode === 'type' ? 'typed' : 'voice'),
        status: stage === 'review' ? 'awaiting_review' : text ? 'transcribed' : 'unprocessed',
        pendingDrafts: stage === 'review' ? drafts : note?.pendingDrafts,
      });
      toast('Saved to Inbox', { action: { label: 'Open Inbox', run: () => navigate('inbox') } });
      closeCapture();
    } catch (e) {
      setError({ text: storageErrorMessage(e), kind: 'storage' });
    }
  };

  const commit = async () => {
    const n = note ?? (await saveNote({ transcript, kind: 'typed' }));
    const res = await commitDrafts(n, drafts);
    const f: Record<string, string[]> = {};
    for (const x of res.failed) f[x.draftId] = x.errors;
    setFailures(f);
    const ids = [...res.created, ...res.updated].map((r) => r.id);
    setSaved((s) => ({ created: s.created + res.created.length, updated: s.updated + res.updated.length, ids: [...s.ids, ...ids] }));
    if (res.failed.length) {
      const failedIds = new Set(res.failed.map((x) => x.draftId));
      setDrafts((all) => all.filter((d) => failedIds.has(d.id)));
      toast(`${ids.length} saved. ${res.failed.length} need${res.failed.length === 1 ? 's' : ''} a little more information.`);
    } else {
      setStage('done');
    }
  };

  /* ---------- render ---------- */

  const privacy = scanForIdentifiers(transcript);
  const accepted = drafts.filter((d) => d.decision !== 'rejected').length;
  const busy = stage === 'transcribing' || stage === 'organising';
  const locBadge = provider && !(noEngine && onPhone()) && (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted">
      <Lock size={12} />
      {provider.mode === 'manual' ? 'Sound only · on this device' : `${provider.label} · ${provider.location === 'local' ? 'on this device' : 'remote'}`}
    </span>
  );

  const title =
    stage === 'review' ? 'Review suggested entries' : stage === 'done' ? 'Saved' : stage === 'recording' ? 'Recording' : req.mode === 'type' && stage === 'transcript' && !note ? 'Write a note' : stage === 'transcript' ? 'Transcript' : 'Record';

  return (
    <div className="fixed inset-0 z-50 flex items-stretch justify-center bg-bg md:bg-black/30" role="dialog" aria-modal="true" aria-label={title}>
      <div className="anim-sheet relative flex h-dvh w-full max-w-3xl flex-col bg-bg md:my-6 md:h-auto md:rounded-3xl md:border md:border-line md:shadow-2xl overflow-hidden">
        <header className="flex items-center gap-3 border-b border-line px-4 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))]">
          <IconButton label="Close" onClick={() => (stage === 'recording' ? setConfirmCancel(true) : closeCapture())}>
            <X size={20} strokeWidth={1.75} />
          </IconButton>
          <h2 className="text-lg font-bold">{title}</h2>
          <div className="ml-auto">{(stage === 'ready' || stage === 'recording') && locBadge}</div>
        </header>

        <div className="flex-1 overflow-y-auto px-4 py-5 md:px-8">
          {error && (
            <Notice tone={error.kind === 'audio-soft' ? 'warn' : 'danger'} icon={<ShieldAlert size={18} />} className="mb-5">
              <p>{error.text}</p>
              {(error.kind === 'permission' || error.kind === 'no-mic' || error.kind === 'unsupported' || error.kind === 'busy' || error.kind === 'failed') && (
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => setStage('transcript')} icon={<Keyboard size={16} />}>
                    Type instead
                  </Button>
                  <Button size="sm" onClick={() => fileInput.current?.click()} icon={<FileAudio size={16} />}>
                    Upload a voice memo
                  </Button>
                  {error.kind !== 'unsupported' && (
                    <Button size="sm" onClick={() => begin(provider)} icon={<RotateCcw size={16} />}>
                      Try again
                    </Button>
                  )}
                </div>
              )}
            </Notice>
          )}

          {stage === 'ready' && (
            <div className="flex min-h-[52vh] flex-col items-center justify-center text-center">
              <p className="text-lg text-muted max-w-sm">{req.prompt ?? 'Speak naturally — surgeries, research, teaching, courses. Several things in one go is fine.'}</p>
              <button type="button" onClick={onMic} disabled={!known} aria-busy={!known} aria-label="Start recording" className="relative mt-10 flex h-28 w-28 items-center justify-center rounded-full bg-accent text-accent-ink shadow-lg transition hover:brightness-110 active:scale-95">
                {known ? <Mic size={44} strokeWidth={1.75} /> : <Spinner className="h-8 w-8" />}
              </button>
              <p className="mt-4 text-muted">{!known ? 'Getting ready…' : !noEngine ? 'Tap and speak. Your words turn into text.' : onPhone() ? 'Tap, then press the microphone on your keyboard and speak.' : 'Tap to record the sound.'}</p>
              {noEngine && (
                <div className="mt-6 max-w-sm rounded-2xl bg-raised p-4 text-left">
                  {settings.transcription.providerId === 'manual' ? (
                    <p>You chose to type notes by hand. <button type="button" className="font-semibold text-accent underline underline-offset-2" onClick={() => void updateSettings({ transcription: { ...settings.transcription, providerId: 'auto' } })}>Turn speech into text instead</button></p>
                  ) : onPhone() ? (
                    <p>Your keyboard turns speech into text here, because {isIOS() && isInstalled() ? 'iPhone Home Screen apps can’t do it reliably themselves' : 'this browser can’t'}. {isIOS() ? 'The microphone is at the bottom right of the keyboard.' : 'The microphone is at the top of the keyboard.'}</p>
                  ) : (
                    <p>This browser can’t turn speech into text. Open the app in Chrome or Edge and it will. Here it can only keep the sound.</p>
                  )}
                </div>
              )}
              <div className="mt-10 flex flex-wrap justify-center gap-2">
                <Button variant="ghost" icon={<Keyboard size={18} />} onClick={() => setStage('transcript')}>
                  Type instead
                </Button>
                {noEngine && onPhone() && canRecordAudio() && (
                  <Button variant="ghost" icon={<FileAudio size={18} />} onClick={() => (setSoundOnly(true), begin(provider))}>
                    Record sound only
                  </Button>
                )}
                <Button variant="ghost" icon={<FileAudio size={18} />} onClick={() => fileInput.current?.click()}>
                  Upload audio
                </Button>
              </div>
            </div>
          )}

          {stage === 'recording' && (
            <div className="flex min-h-[52vh] flex-col items-center justify-center text-center">
              <div className="flex items-center gap-2 text-sm font-medium">
                <span className={cx('h-2.5 w-2.5 rounded-full', paused ? 'bg-muted' : 'bg-danger animate-pulse')} aria-hidden />
                {paused ? 'Paused' : recorder.current ? 'Recording' : 'Listening'}
                <span className="tabular-nums text-muted">{formatDuration(elapsed)}</span>
              </div>
              <Level level={paused ? 0 : level} />
              <div className="mt-6 min-h-[6rem] w-full max-w-xl text-left text-[1.0625rem] leading-relaxed" aria-live="polite">
                {transcript || partial ? (
                  <p>
                    {transcript} <span className="text-muted">{partial}</span>
                  </p>
                ) : (
                  <p className="text-center text-muted">{provider?.mode === 'live' ? (recorder.current ? 'Your words will appear here…' : 'Your words will appear here. On a phone only the words are kept, not the sound.') : 'The recording is saved on this device as you speak.'}</p>
                )}
              </div>
              {(silent || error?.kind === 'transcription') && (
                <div role="status" className="mt-4 w-full max-w-md rounded-2xl bg-raised p-4 text-left">
                  <p className="font-semibold">No words are coming through</p>
                  <p className="mb-3 text-muted">{recorder.current ? 'The sound is being kept, so you can carry on. ' : ''}{onPhone() ? 'Your keyboard can turn speech into text instead: press its microphone and speak.' : 'Check the internet connection and that this page may use the microphone.'}</p>
                  {onPhone() && !recorder.current && <Button variant="primary" icon={<Keyboard size={18} />} onClick={useKeyboard}>Use the keyboard microphone</Button>}
                </div>
              )}
              <div className="mt-10 flex items-center gap-4">
                <Button size="lg" onClick={togglePause} icon={paused ? <Play size={18} /> : <Pause size={18} />}>
                  {paused ? 'Resume' : 'Pause'}
                </Button>
                <button type="button" onClick={() => void stop()} aria-label="Stop and review" className="flex h-20 w-20 items-center justify-center rounded-full bg-ink text-bg shadow-lg active:scale-95 transition">
                  <Square size={28} fill="currentColor" />
                </button>
                <Button size="lg" variant="ghost" onClick={() => setConfirmCancel(true)}>
                  Cancel
                </Button>
              </div>
            </div>
          )}

          {busy && (
            <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3 text-muted">
              <Spinner className="h-6 w-6" />
              <p>{stage === 'transcribing' ? 'Saving and transcribing…' : 'Organising into entries…'}</p>
            </div>
          )}

          {stage === 'transcript' && (
            <div className="space-y-4">
              {audioUrl && <audio controls src={audioUrl} className="w-full" aria-label="Original recording" />}
              {note?.transcriptionLocation && (
                <p className="text-xs text-muted inline-flex items-center gap-1.5">
                  <Lock size={12} /> Transcribed {note.transcriptionLocation === 'remote' ? `remotely by ${providerById(note.transcriptionProvider ?? '')?.label ?? 'an external service'}` : note.transcriptionLocation === 'local' ? 'on this device' : 'by hand'}
                </p>
              )}
              <label htmlFor="op-transcript" className="block text-sm font-medium">
                {audioUrl && !transcript ? 'Listen back and type the key points' : transcript ? 'Check and correct the text' : onPhone() ? 'Press the microphone on your keyboard and speak' : 'Type your note'}
              </label>
              {audioUrl && !transcript && !soundOnly && (
                <p className="text-muted">{consentFor ? 'Speech to text was off for this recording. ' : ''}Finished recordings can’t be turned into text here. It happens while you speak{consentFor ? <>: next time choose <b>Allow</b></> : ''}.</p>
              )}
              <Textarea
                id="op-transcript"
                autoFocus
                autoCapitalize="sentences"
                value={transcript}
                onChange={(e) => setTranscript(e.target.value)}
                rows={9}
                className="text-[1.0625rem]"
                placeholder="e.g. Did a PFNA for an intertrochanteric fracture as primary surgeon under direct supervision of Dr Rao. Attended the hip arthroscopy webinar in the evening."
              />
              {corrections.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="text-muted">Vocabulary:</span>
                  {corrections.slice(0, 8).map((c, i) => (
                    <Pill key={i} tone="accent">
                      {c.from} → {c.to}
                    </Pill>
                  ))}
                  <button
                    type="button"
                    className="text-accent hover:underline"
                    onClick={() => {
                      if (rawBeforeVocab !== null) setTranscript(rawBeforeVocab);
                      setCorrections([]);
                      setRawBeforeVocab(null);
                    }}
                  >
                    Undo
                  </button>
                </div>
              )}
              {privacy.length > 0 && (
                <Notice tone="danger" icon={<ShieldAlert size={18} />}>
                  Possible patient identifier: {privacy.map((p) => `“${p.match}” (${p.message.toLowerCase()})`).join(', ')}. Please remove it — this is a professional record, not a clinical one.
                </Notice>
              )}
              {note?.status === 'converted' || note?.status === 'partially_converted' ? (
                <p className="text-sm text-muted">{note.createdRecordIds.length} entries were already created from this note. Organising again will suggest new ones.</p>
              ) : null}
            </div>
          )}

          {stage === 'review' && (
            <div className="space-y-4">
              <p className="text-sm text-muted">Check each suggestion. Blank means it wasn't clear from what you said — nothing is guessed. Untick anything you don't want.</p>
              <Review drafts={drafts} setDrafts={setDrafts} unmatched={unmatched} recordingDate={recordingDate} failures={failures} />
            </div>
          )}

          {stage === 'done' && (
            <div className="flex min-h-[46vh] flex-col items-center justify-center text-center">
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-ok/15 text-ok">
                <Check size={32} />
              </span>
              <p className="mt-4 text-xl font-semibold">
                {saved.created} {saved.created === 1 ? 'entry' : 'entries'} saved
                {saved.updated ? `, ${saved.updated} updated` : ''}
              </p>
              <p className="mt-1 text-muted">The original note stays in your Inbox{note?.audioId ? ' with its audio' : ''}.</p>
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                {saved.ids.length === 1 && (
                  <Button onClick={() => {
                    closeCapture();
                    openRecord(saved.ids[0]);
                  }}>
                    View entry
                  </Button>
                )}
                <Button variant="primary" onClick={closeCapture}>
                  Done
                </Button>
              </div>
            </div>
          )}
        </div>

        {(stage === 'transcript' || stage === 'review') && (
          <footer className="flex flex-wrap items-center gap-2 border-t border-line px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-8">
            <Button variant="ghost" icon={<Inbox size={18} />} onClick={() => void saveToInbox()} disabled={!transcript.trim() && !note}>
              Save for later
            </Button>
            {stage === 'transcript' && (
              <Button variant="primary" className="ml-auto" icon={<Wand2 size={18} />} disabled={!transcript.trim()} onClick={() => void organise()}>
                Organise
              </Button>
            )}
            {stage === 'review' && (
              <>
                <Button className="ml-auto" onClick={() => setStage('transcript')}>
                  Edit text
                </Button>
                <Button variant="primary" className="order-first w-full sm:order-none sm:w-auto" disabled={!accepted} onClick={() => void commit()}>
                  Save {accepted} {accepted === 1 ? 'entry' : 'entries'}
                </Button>
              </>
            )}
          </footer>
        )}
        <input ref={fileInput} type="file" accept="audio/*,.m4a,.mp3,.wav,.webm,.ogg,.aac" className="sr-only" onChange={(e) => void onUpload(e.target.files?.[0])} />
      </div>

      <ConfirmDialog open={confirmCancel} title="Discard this recording?" body="The audio recorded so far will be deleted." confirmLabel="Discard" danger onCancel={() => setConfirmCancel(false)} onConfirm={() => void cancel()} />
      {askConsent && consentFor && (
        <ConsentDialog
          provider={consentFor}
          onCancel={() => setAskConsent(false)}
          onLocalOnly={
            canRecordAudio()
              ? () => {
                  setSoundOnly(true);
                  setAskConsent(false);
                  begin(providerById('manual') ?? null);
                }
              : undefined
          }
          onAllow={() => {
            setAskConsent(false);
            void updateSettings({ consents: { ...settings.consents, [consentFor.id]: nowISO() } });
            setProvider(consentFor);
            setConsentFor(null);
            begin(consentFor); // still inside the click
          }}
        />
      )}
    </div>
  );
}

function Level({ level }: { level: number }) {
  const bars = 24;
  return (
    <div className="mt-8 flex h-16 items-center gap-1" aria-hidden>
      {Array.from({ length: bars }, (_, i) => {
        const shape = Math.sin((i / (bars - 1)) * Math.PI);
        const h = Math.max(6, Math.round(64 * level * shape * (0.6 + 0.4 * Math.abs(Math.sin(i * 1.7 + level * 9)))));
        return <span key={i} className="w-1.5 rounded-full bg-accent/70 transition-[height] duration-100" style={{ height: h }} />;
      })}
    </div>
  );
}

export function ConsentDialog({ provider, onAllow, onCancel, onLocalOnly }: { provider: { label: string; description: string; id: string }; onAllow: () => void; onCancel: () => void; onLocalOnly?: () => void }) {
  return (
    <ConfirmDialog
      open
      title="Turn your speech into text?"
      confirmLabel="Allow"
      onCancel={onCancel}
      onConfirm={onAllow}
      children={
        onLocalOnly ? (
          <button type="button" className="mt-4 text-sm text-accent hover:underline" onClick={onLocalOnly}>
            No, only keep the sound. I’ll type it up myself
          </button>
        ) : undefined
      }
      body={
        <div className="space-y-2 text-ink">
          <p>{provider.description}</p>
          <p className="text-muted">What is sent: your spoken words while you record. Stored audio is never uploaded automatically.</p>
          <p className="rounded-lg bg-warn/10 px-3 py-2">Do not say patient names, hospital numbers or other identifiers.</p>
          <p className="text-muted">You can turn this off any time in Settings → Voice.</p>
        </div>
      }
    />
  );
}

export function noteSummary(n: VoiceNote, df: Parameters<typeof formatDate>[1]): string {
  return `${formatDate(n.createdAt, df)}${n.duration ? ` · ${formatDuration(n.duration)}` : ''}`;
}

export const typeLabel = (t: keyof typeof MODULES) => MODULES[t].label;
