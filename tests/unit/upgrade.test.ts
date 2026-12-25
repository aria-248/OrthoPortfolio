import Dexie from 'dexie';
import { useDatabase, SEED_STAMP } from '@/db/db';
import { ensureSeeded, getSettings, updateRecord } from '@/db/repo';
import { createBackup, parseBackupText } from '@/services/backup/backup';

it('upgrades a first-version database in place and loses nothing', async () => {
  const name = `op-old-${Date.now()}`;
  const old = new Dexie(name);
  old.version(1).stores({ records: 'id, type, updatedAt, createdAt, parentId, *tags', notes: 'id, createdAt, status', audio: 'id, noteId', audioChunks: '++id, sessionId, [sessionId+seq]', files: 'id, recordId', taxonomy: 'id, kind', tags: 'id, label', vocabulary: 'id, term', history: '++id, at, recordId, action', settings: 'key' });
  await old.table('records').add({ id: 'r1', type: 'case', data: { date: '2026-12-01', procedure: 'DHS' }, tags: ['t1'], createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z', deletedAt: null });
  await old.table('tags').add({ id: 't1', label: 'thesis', aliases: [], color: 'teal', group: 'user', createdAt: 'x' });
  await old.table('taxonomy').add({ id: 'x1', kind: 'procedure', label: 'My own operation', aliases: [], archived: false, order: 0, system: false });
  await old.table('vocabulary').add({ id: 'v1', term: 'PFNA', variants: ['pfn a'], ambiguous: false });
  await old.table('history').add({ at: 'x', action: 'created', summary: 'Case: DHS' });
  await old.table('settings').add({ key: 'app', value: { onboarded: true, accent: 'indigo', profile: { fullName: 'Dr Old' } } });
  old.close();

  const db = useDatabase(name);
  await ensureSeeded();
  expect((await db.records.get('r1'))?.data.procedure).toBe('DHS');
  expect((await db.taxonomy.get('x1'))!.updatedAt! > SEED_STAMP).toBe(true);
  expect((await db.history.toArray())[0].uid).toBeTruthy();
  const s = await getSettings();
  expect(s).toMatchObject({ onboarded: true, look: 'jacaranda', scene: 'daily' });
  expect(s.profile.fullName).toBe('Dr Old');
  await updateRecord('r1', { data: { role: 'Primary surgeon' } });
  expect((await parseBackupText(JSON.stringify(await createBackup()))).kind).toBe('ok');
});
