import { db } from '@/db/db';
import { createRecord, deleteRecord, findOrCreateTag } from '@/db/repo';
import { createBackup, parseBackupText, restoreBackup } from '@/services/backup/backup';
const wipe = async () => { await db.records.clear(); await db.tags.clear(); };
test('A two identical cases on one day survive a merge restore', async () => {
  await createRecord('case', { date: '2026-12-01', procedure: 'PFNA' }); await createRecord('case', { date: '2026-12-01', procedure: 'PFNA' });
  const b = await createBackup(); await wipe(); await restoreBackup(b, 'merge'); expect(await db.records.count()).toBe(2);
});
test('B deletion bumps updatedAt so it can travel', async () => {
  const r = await createRecord('case', { date: '2026-12-01', procedure: 'PFNA' }); await new Promise(r => setTimeout(r, 5)); await deleteRecord(r.id);
  expect((await db.records.get(r.id))!.updatedAt > r.updatedAt).toBe(true);
});
test('C tag with same label but other id keeps its records tagged', async () => {
  const t = await findOrCreateTag('thesis'); await createRecord('case', { date: '2026-12-01', procedure: 'PFNA' }, { tags: [t.id] });
  const b = await createBackup(); await wipe(); await findOrCreateTag('Thesis'); await restoreBackup(b, 'merge');
  const r = (await db.records.toArray())[0]; expect(await db.tags.get(r.tags[0])).toBeTruthy();
});
test('D damage inside a recording is noticed', async () => {
  await db.audio.put({ id: 'a', noteId: 'n', mime: 'audio/webm', createdAt: 'x', blob: new Blob([new Uint8Array(500)]) });
  const b = await createBackup(); const s = b.blobs.audio[0].base64; b.blobs.audio[0].base64 = s.slice(0, 300) + 'B' + s.slice(301);
  expect((await parseBackupText(JSON.stringify(b))).kind).toBe('invalid');
});
