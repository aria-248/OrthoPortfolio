import { Component, type ReactNode } from 'react';
import { Button } from '@/components/ui';
import { downloadBackup } from '@/services/backup/download';

/** If one screen breaks, the rest of the app — and the way to the data — stays usable. */
export class Boundary extends Component<{ children: ReactNode }, { error: Error | null; note: string }> {
  state = { error: null as Error | null, note: '' };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    const { error, note } = this.state;
    if (!error) return this.props.children;
    const stale = /dynamically imported module|Importing a module script failed|error loading dynamically/i.test(error.message);
    return (
      <div role="alert" className="mx-auto max-w-lg rounded-3xl border border-line bg-surface p-6">
        <h1 className="text-xl font-bold">{stale ? 'The app has been updated' : 'This screen ran into a problem'}</h1>
        <p className="mt-2 text-muted">{stale ? 'Reload to carry on.' : 'Your records are not affected. Reload to try again, or save a backup file first.'}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => location.reload()}>Reload</Button>
          {!stale && <Button onClick={() => void downloadBackup().then((t) => this.setState({ note: t }), (e: Error) => this.setState({ note: e.message }))}>Download backup</Button>}
        </div>
        {note && <p className="mt-3 text-sm">{note}</p>}
        {!stale && <p className="mt-4 break-words text-sm text-muted">Details: {error.message}</p>}
      </div>
    );
  }
}
