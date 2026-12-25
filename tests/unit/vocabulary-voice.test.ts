import { applyVocabulary } from '@/services/extraction/vocabulary';
import { DEFAULT_VOCABULARY } from '@/domain/seed';
import { hasConsent, providerById, resolveProvider } from '@/services/transcription/providers';
import { DEFAULT_SETTINGS, mergeSettings } from '@/domain/settings';
import { extractRules } from '@/services/extraction/rules';
import { ctx, values } from './helpers';

const vocab = DEFAULT_VOCABULARY.map((v, i) => ({ ...v, id: String(i) }));

describe('medical vocabulary', () => {
  it('corrects mis-heard terms and casing without expanding abbreviations', () => {
    const r = applyVocabulary('did a p f n a and an oriff of the ankle for an inter trochanteric fracture, then dhs', vocab);
    expect(r.text).toBe('did a PFNA and an ORIF of the ankle for an intertrochanteric fracture, then DHS');
    expect(r.corrections.map((c) => c.to)).toEqual(expect.arrayContaining(['PFNA', 'ORIF', 'intertrochanteric', 'DHS']));
    expect(r.text).not.toMatch(/proximal femoral/i);
  });

  it('does not touch words that only contain a term', () => {
    expect(applyVocabulary('the thrombosis risk', vocab).text).toBe('the thrombosis risk');
    expect(applyVocabulary('acl', vocab).text).toBe('ACL');
  });

  it('marks an ambiguous abbreviation as low confidence', () => {
    const procs = [{ label: 'CR', aliases: [], meta: {} }];
    const { drafts } = extractRules('Did a CR under anaesthesia as first assistant.', ctx({ procedures: procs, vocabulary: vocab }));
    expect(values(drafts[0]).procedure).toBe('CR');
    expect(drafts[0].fields.procedure.confidence).toBeLessThan(0.75);
  });
});

describe('voice to text', () => {
  it('falls back to typing when no engine is available, and never uses a remote engine without consent', async () => {
    const s = mergeSettings(DEFAULT_SETTINGS);
    const { provider } = await resolveProvider(s);
    expect(provider.id).toBe('manual');

    class FakeSR {
      lang = '';
      continuous = false;
      interimResults = false;
      onresult: ((e: unknown) => void) | null = null;
      onerror = null;
      onend: (() => void) | null = null;
      start() {
        setTimeout(() => this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: 'Did a DHS as first assistant' }], { isFinal: true })] }), 0);
      }
      stop() {
        this.onend?.();
      }
    }
    (window as unknown as { webkitSpeechRecognition: unknown }).webkitSpeechRecognition = FakeSR;
    const r1 = await resolveProvider(s);
    expect(r1.provider.id).toBe('manual');
    expect(r1.needsConsent?.id).toBe('web-speech');
    expect(hasConsent(s, 'web-speech')).toBe(false);

    const consented = mergeSettings({ ...s, consents: { 'web-speech': new Date().toISOString() } });
    const r2 = await resolveProvider(consented);
    expect(r2.provider.id).toBe('web-speech');
    expect(r2.provider.location).toBe('remote');

    // live transcription delivers final text
    let text = '';
    const session = providerById('web-speech')!.startLive!('en-IN', { onPartial: () => {}, onFinal: (t) => (text += t), onEnd: () => {}, onError: (m) => { throw new Error(m); } });
    await new Promise((r) => setTimeout(r, 5));
    await session.stop();
    expect(text.trim()).toBe('Did a DHS as first assistant');
    delete (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;
  });
});
