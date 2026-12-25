import { useEffect, useMemo, useRef, useState } from 'react';
import { FileText, ImageDown } from 'lucide-react';
import { useApp } from '@/app/state';
import { logHistory } from '@/db/repo';
import { Button, Select, Spinner } from '@/components/ui';
import type { ProRecord } from '@/domain/types';
import { localISODate, str } from '@/lib/util';
import { buildSnapshot, drawSnapshot, PIC, snapshotPDF, snapshotPNG } from '@/services/export/snapshot';
import { saveFile } from '@/services/platform/host';

export function SnapshotCard({ records }: { records: ProRecord[] }) {
  const { settings, toast, navigate } = useApp();
  const [year, setYear] = useState('');
  const [photo, setPhoto] = useState(false);
  const [busy, setBusy] = useState('');
  const pic = useRef<HTMLCanvasElement>(null);
  const model = useMemo(() => buildSnapshot(records, settings, { year, photo }), [records, settings, year, photo]);
  const years = useMemo(() => [...new Set(records.filter((r) => r.type !== 'plan' && r.type !== 'task').map((r) => str(r.data.date).slice(0, 4)).filter((y) => /^\d{4}$/.test(y) && y <= localISODate().slice(0, 4)))].sort().reverse(), [records]);
  useEffect(() => {
    if (pic.current && !model.empty) void drawSnapshot(pic.current, model);
  }, [model]);
  const save = async (kind: 'pdf' | 'png') => {
    setBusy(kind);
    try {
      const name = `${[settings.profile.fullName, 'snapshot', year].filter(Boolean).join(' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()}.${kind}`;
      await saveFile(name, kind === 'pdf' ? await snapshotPDF(model) : await snapshotPNG(model), kind === 'pdf' ? 'application/pdf' : 'image/png');
      await logHistory('exported', `Portfolio snapshot (${kind.toUpperCase()})`);
    } catch (e) {
      toast((e as Error).message, { tone: 'danger' });
    }
    setBusy('');
  };
  if (model.empty) return null;
  return (
    <section className="rounded-2xl border border-line bg-surface p-4">
      <h2 className="font-bold">One-page snapshot</h2>
      <p className="mb-4 text-muted">Your record on a single page, to send or put with your résumé.</p>
      <div className="flex flex-col gap-4 lg:flex-row lg:gap-6">
        <canvas ref={pic} width={PIC.w} height={PIC.h} role="img" aria-label={`Preview: ${model.name}, ${model.numbers.map(([n, l]) => `${n} ${l}`).join(', ')}`} className="mx-auto h-auto w-full max-w-[16rem] lg:mx-0 rounded-lg border border-line shadow-md" />
        <div className="flex-1 space-y-4">
          {years.length > 1 && <label className="block space-y-1"><span className="text-sm font-medium">Period</span><Select value={year} onChange={(e) => setYear(e.target.value)}><option value="">Everything</option>{years.map((y) => <option key={y}>{y}</option>)}</Select></label>}
          {settings.avatar && <label className="flex items-center gap-3"><input type="checkbox" className="h-5 w-5 accent-[rgb(var(--accent))]" checked={photo} onChange={(e) => setPhoto(e.target.checked)} />Include my photo</label>}
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" disabled={!!busy} icon={busy === 'pdf' ? <Spinner /> : <FileText size={18} />} onClick={() => void save('pdf')}>Download PDF</Button>
            <Button disabled={!!busy} icon={busy === 'png' ? <Spinner /> : <ImageDown size={18} />} onClick={() => void save('png')}>Download picture</Button>
          </div>
          <p className="text-sm text-muted">Use the PDF for applications, because its words can be searched and copied. {!settings.profile.fullName && <button type="button" className="font-semibold text-accent underline underline-offset-2" onClick={() => navigate('settings-profile')}>Add your name</button>}</p>
          <Button size="sm" variant="ghost" onClick={() => navigate('portfolio-cv')}>Need a full CV or a spreadsheet?</Button>
        </div>
      </div>
    </section>
  );
}
