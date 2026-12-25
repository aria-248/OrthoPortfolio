import { useState } from 'react';
import { useApp } from '@/app/state';
import { getSettings, saveSettings } from '@/db/repo';
import { Button, Notice, Sheet, Spinner } from '@/components/ui';
import { IosSteps } from '@/components/InstallCard';
import { isInstalled, isIOS } from '@/services/platform/host';
import { codeToLink, linkToCode, type DriveLink } from '@/services/sync/drive';
import { connectDrive } from '@/services/sync/engine';

/** A link or QR code from another device. Read once, then removed from the address bar. */
let fromLink: DriveLink | null = null;
if (typeof location !== 'undefined' && location.hash.startsWith('#connect-')) {
  fromLink = codeToLink(location.hash);
  history.replaceState(null, '', location.pathname);
}

/** After joining, skip the questions the other device already answered. */
export async function finishJoining(): Promise<void> {
  const s = await getSettings();
  if (!s.onboarded) await saveSettings({ onboarded: true });
}

export function JoinFromLink() {
  const { toast, navigate } = useApp();
  const [link, setLink] = useState(fromLink);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!link) return null;
  const close = () => {
    fromLink = null;
    setLink(null);
  };
  const safari = isIOS() && !isInstalled();
  return (
    <Sheet open onClose={close} title="Connect this device">
      {safari ? (
        <div className="space-y-5">
          <p>On an iPhone or iPad, the Home Screen app keeps its own separate records, so connect from there:</p>
          <IosSteps />
          <p>Then choose <b>I’ve used this before</b> and paste the connection code.</p>
          <Button variant="primary" onClick={() => void navigator.clipboard.writeText(linkToCode(link)).then(() => toast('Code copied'), () => toast('Copy it from the other device instead'))}>Copy the connection code</Button>
        </div>
      ) : (
        <div className="space-y-5">
          <p className="text-lg">This brings your records here from Google Drive and keeps both devices the same.</p>
          <p className="text-muted">Only continue if you made this code yourself, on your own device.</p>
          {error && <Notice tone="danger">{error}</Notice>}
          <div className="flex gap-2">
            <Button variant="primary" size="lg" disabled={busy} icon={busy ? <Spinner /> : undefined} onClick={async () => {
              setBusy(true);
              setError('');
              try {
                await connectDrive(link);
                await finishJoining();
                toast('Connected');
                close();
                navigate('backup');
              } catch (e) {
                setError((e as Error).message);
              }
              setBusy(false);
            }}>Connect</Button>
            <Button size="lg" onClick={close}>Not now</Button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
