import { useApp } from '@/app/state';
import { Button } from '@/components/ui';
import { displayName } from '@/domain/settings';

/** Crop to a small square so it never slows anything down. */
async function squarePhoto(file: File): Promise<string> {
  const img = await createImageBitmap(file);
  const side = Math.min(img.width, img.height);
  const c = document.createElement('canvas');
  c.width = c.height = 192;
  c.getContext('2d')!.drawImage(img, (img.width - side) / 2, (img.height - side) / 2.6, side, side, 0, 0, 192, 192);
  return c.toDataURL('image/jpeg', 0.85);
}

export function Avatar() {
  const { settings: s, updateSettings, toast } = useApp();
  return (
    <div className="flex items-center gap-4">
      <span className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full bg-accent text-3xl font-bold text-accent-ink">
        {s.avatar ? <img src={s.avatar} alt="Your photo" className="h-full w-full object-cover" /> : (displayName(s.profile).replace(/^(dr|prof)\.?\s+/i, '')[0] ?? 'Y').toUpperCase()}
      </span>
      <div className="flex flex-wrap gap-2">
        <label className="inline-flex h-11 cursor-pointer items-center rounded-xl border border-line bg-surface px-4 font-semibold hover:bg-raised focus-within:ring-2 focus-within:ring-accent">
          {s.avatar ? 'Change photo' : 'Add your photo'}
          <input type="file" accept="image/*" className="sr-only" onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void squarePhoto(f).then((avatar) => updateSettings({ avatar }), () => toast('That picture could not be opened', { tone: 'danger' }));
          }} />
        </label>
        {s.avatar && <Button variant="ghost" onClick={() => void updateSettings({ avatar: '' })}>Remove</Button>}
      </div>
    </div>
  );
}
