import { db, useDatabase, type OrthoDB } from '@/db/db';
import { createRecord, deleteNote, deleteRecord, ensureSeeded, findOrCreateTag, getSettings, purgeRecord, saveSettings, updateRecord } from '@/db/repo';
import { collectTables, parseBackupText, restoreBackup, stateHash } from '@/services/backup/backup';
import { goBackTo, readSnapshot, takeSnapshot } from '@/services/backup/snapshots';
import { cleanUrl, codeToLink, linkToCode, scriptFor } from '@/services/sync/drive';
import { connectDrive, readDriveVersion, syncNow, syncState } from '@/services/sync/engine';
import { FakeGoogle } from './fake-google';

const link = { url: 'http://localhost:9/exec', key: 'secret-key' };
let g: FakeGoogle;
const made: string[] = [];
const wait = () => new Promise((r) => setTimeout(r, 4));

/** Two devices = two databases; `on` switches which one the app is using. */
async function device(): Promise<string> {
  const name = `op-dev-${Math.random()}`;
  made.push(name);
  useDatabase(name);
  await ensureSeeded();
  return name;
}
const on = (name: string): OrthoDB => useDatabase(name);
const hash = async () => stateHash(await collectTables(true));
const c = (over = {}) => ({ date: '2026-12-01', procedure: 'PFNA', ...over });

beforeEach(() => {
  g = new FakeGoogle(link.key);
  vi.stubGlobal('fetch', g.fetch);
});
afterEach(() => vi.unstubAllGlobals());

describe('Google Drive backup', () => {
  it('saves everything to Drive and gives it all back to an empty device', async () => {
    await device();
    await saveSettings({ onboarded: true, profile: { ...(await getSettings()).profile, fullName: 'Dr Test' }, look: 'jacaranda' });
    const r = await createRecord('case', c());
    await createRecord('followup', { date: '2027-01-02', outcome: 'Pending follow-up' }, { parentId: r.id });
    await db.notes.put({ id: 'n1', createdAt: 'x', updatedAt: '', transcript: 'did a PFNA', status: 'converted', tags: [], createdRecordIds: [r.id], kind: 'voice', audioId: 'a1' });
    await db.audio.put({ id: 'a1', noteId: 'n1', mime: 'audio/webm', createdAt: '2026-12-01T00:00:00Z', blob: new Blob([new Uint8Array([1, 2, 3])]) });
    await db.files.put({ id: 'f1', name: 'MBBS certificate.pdf', mime: 'application/pdf', size: 3, blob: new Blob(['pdf']), createdAt: '2026-12-01T00:00:00Z' });
    await connectDrive(link);
    expect(syncState()).toMatchObject({ phase: 'idle', pending: false });
    expect(g.live('Versions')).toHaveLength(1);
    expect(g.live('Recordings and files').map((f) => f.name).sort()).toEqual(['2026-12-01_mbbs-certificate_f1.pdf', '2026-12-01_recording-2026-12-01_a1.webm']);
    expect(g.live('Versions')[0].bytes.toString()).not.toContain(link.key); // the key never leaves in a backup

    await device();
    await connectDrive(link);
    expect(await db.records.count()).toBe(2);
    expect((await getSettings()).profile.fullName).toBe('Dr Test');
    expect((await getSettings()).look).toBe('jacaranda');
    expect((await db.audio.get('a1'))?.blob.size).toBe(3);
    expect(await (await db.files.get('f1'))!.blob.text()).toBe('pdf');
  });

  it('a wiped app never overwrites the backup', async () => {
    const a = await device();
    for (let i = 0; i < 12; i++) await createRecord('case', c({ procedure: `P${i}` }));
    await connectDrive(link);
    await on(a).delete();
    await device();
    await connectDrive(link);
    expect(await db.records.count()).toBe(12);
    expect(JSON.parse(g.live('Versions').at(-1)!.bytes.toString()).tables.records).toHaveLength(12);
  });

  it('edits, deletions and permanent deletions travel both ways and the devices end up identical', async () => {
    const a = await device();
    const r1 = await createRecord('case', c());
    const r2 = await createRecord('case', c({ procedure: 'DHS' }));
    const r3 = await createRecord('case', c({ procedure: 'TKR' }));
    await connectDrive(link);
    const b = await device();
    await connectDrive(link);
    await wait();
    await updateRecord(r1.id, { data: { diagnosis: 'IT fracture' } });
    await deleteRecord(r2.id);
    await deleteRecord(r3.id);
    await purgeRecord(r3.id);
    await createRecord('case', c({ procedure: 'THR' }));
    await syncNow();
    on(a);
    await createRecord('case', c({ procedure: 'ORIF' }));
    await syncNow();
    expect((await db.records.get(r1.id))?.data.diagnosis).toBe('IT fracture');
    expect((await db.records.get(r2.id))?.deletedAt).toBeTruthy();
    expect(await db.records.get(r3.id)).toBeUndefined();
    const ha = await hash();
    on(b);
    await syncNow();
    expect((await db.records.toArray()).map((r) => r.data.procedure).sort()).toEqual(['DHS', 'ORIF', 'PFNA', 'THR']);
    expect(await hash()).toBe(ha);
    // settled: further syncs send nothing
    g.calls = [];
    await syncNow();
    on(a);
    await syncNow();
    expect(g.calls.filter((x) => x === 'push')).toEqual([]);
  });

  it('when both devices edit one entry, the later edit wins and the other is kept in the history', async () => {
    const a = await device();
    const r = await createRecord('case', c());
    await connectDrive(link);
    const b = await device();
    await connectDrive(link);
    await wait();
    on(a);
    await updateRecord(r.id, { data: { notes: 'from A' } });
    await wait();
    on(b);
    await updateRecord(r.id, { data: { notes: 'from B' } });
    await syncNow();
    on(a);
    await syncNow();
    expect((await db.records.get(r.id))?.data.notes).toBe('from B');
    const kept = (await db.history.toArray()).find((h) => /two devices/.test(h.summary));
    expect((kept?.before as { data: { notes: string } }).data.notes).toBe('from A');
  });

  it('joins a tag and a country made on both devices, keeping links', async () => {
    const a = await device();
    const t1 = await findOrCreateTag('thesis');
    await createRecord('case', c(), { tags: [t1.id] });
    const p1 = await createRecord('pathway', { country: 'UK', goal: 'Fellowship' });
    await createRecord('requirement', { category: 'Examinations', requirement: 'x' }, { parentId: p1.id });
    const b = await device();
    const t2 = await findOrCreateTag('Thesis');
    await createRecord('case', c({ procedure: 'DHS' }), { tags: [t2.id] });
    const p2 = await createRecord('pathway', { country: 'UK', priority: 'High' });
    await createRecord('requirement', { category: 'References', requirement: 'y' }, { parentId: p2.id });
    on(a);
    await connectDrive(link);
    on(b);
    await connectDrive(link);
    on(a);
    await syncNow();
    for (const d of [a, b]) {
      on(d);
      expect(await db.tags.count()).toBe(1);
      const tag = (await db.tags.toArray())[0].id;
      expect((await db.records.where('type').equals('case').toArray()).every((r) => r.tags[0] === tag)).toBe(true);
      const paths = await db.records.where('type').equals('pathway').toArray();
      expect(paths).toHaveLength(1);
      expect(paths[0].data).toMatchObject({ goal: 'Fellowship', priority: 'High' });
      expect(await db.records.where('parentId').equals(paths[0].id).count()).toBe(2);
    }
  });

  it('retries when another device saves in between', async () => {
    const a = await device();
    await createRecord('case', c());
    await connectDrive(link);
    const b = await device();
    await connectDrive(link);
    // B is about to push; A's newer version lands first
    on(a);
    await createRecord('case', c({ procedure: 'A2' }));
    const fromA = JSON.parse(JSON.stringify(await (await import('@/services/backup/backup')).createVersion()));
    on(b);
    await createRecord('case', c({ procedure: 'B2' }));
    g.beforePush = () => {
      const base = g.run<{ id: string }[]>('readList_()').at(-1)!.id;
      g.post(JSON.stringify({ key: link.key, action: 'push', base, payload: JSON.stringify(fromA), name: 'x.json', count: 2 }));
    };
    await syncNow();
    expect(syncState().phase).toBe('idle');
    expect((await db.records.toArray()).map((r) => r.data.procedure).sort()).toEqual(['A2', 'B2', 'PFNA']);
  });

  it('keeps working offline and sends later; refuses a wrong key and a damaged version', async () => {
    await device();
    await createRecord('case', c());
    await connectDrive(link);
    g.online = false;
    await createRecord('case', c({ procedure: 'DHS' }));
    expect(await syncNow()).toBe(false);
    expect(syncState().phase).toBe('offline');
    expect(await db.records.count()).toBe(2);
    g.online = true;
    await syncNow();
    expect(JSON.parse(g.live('Versions').at(-1)!.bytes.toString()).tables.records).toHaveLength(2);

    await device();
    await expect(connectDrive({ ...link, key: 'wrong' })).rejects.toThrow(/different key/);

    g.live('Versions').at(-1)!.bytes = Buffer.from('{"format":"orthoportfolio-backup"');
    await createRecord('case', c({ procedure: 'MINE' }));
    const before = g.live('Versions').length;
    await expect(connectDrive(link)).rejects.toThrow(/can’t be read/);
    expect(await db.records.count()).toBe(1);
    expect(g.live('Versions')).toHaveLength(before);
  });

  it('locks backups and recordings with a password', async () => {
    await device();
    await createRecord('case', c());
    await db.files.put({ id: 'f1', name: 'Reg.pdf', mime: 'application/pdf', size: 6, blob: new Blob(['SECRET']), createdAt: '2026-12-01T00:00:00Z' });
    await connectDrive(link, 'correct horse');
    expect(g.live('Versions')[0].bytes.toString()).not.toContain('PFNA');
    expect(g.live('Recordings and files')[0].bytes.toString()).not.toContain('SECRET');
    await device();
    await connectDrive(link);
    expect(syncState().phase).toBe('password');
    expect(await db.records.count()).toBe(0);
    const { unlockDrive } = await import('@/services/sync/engine');
    expect(await unlockDrive('wrong password')).toBe(false);
    expect(await unlockDrive('correct horse')).toBe(true);
    expect(await db.records.count()).toBe(1);
    expect(await (await db.files.get('f1'))!.blob.text()).toBe('SECRET');
    expect(JSON.parse(await readDriveVersion(g.run<{ id: string }[]>('readList_()').at(-1)!.id)).tables.records).toHaveLength(1);
  }, 30000);

  it.each([['open', undefined], ['locked', 'correct horse']])('any version read back from Drive (%s) can be gone back to, and restored as a file', async (_n, pw) => {
    await device();
    const tag = await findOrCreateTag('Trauma – night');
    await createRecord('case', c({ procedure: 'PFNA', learning: 'Consultant’s tip', trainer: 'S-TS' }), { tags: [tag.id] });
    await db.notes.put({ id: 'n1', createdAt: 'x', updatedAt: '', transcript: 'did a PFNA', status: 'converted', tags: [], createdRecordIds: [], kind: 'voice' });
    await connectDrive(link, pw);
    const first = syncState().versions[0].id;
    await wait();
    await createRecord('case', c({ procedure: 'TKR' }));
    await syncNow();

    const text = await readDriveVersion(first);
    expect((await parseBackupText(text)).kind).toBe('ok');
    expect(await goBackTo(text)).toMatchObject({ movedToTrash: 1 });
    expect((await db.records.toArray()).filter((r) => !r.deletedAt).map((r) => r.data.procedure)).toEqual(['PFNA']);

    await device();
    const p = await parseBackupText(text);
    if (p.kind !== 'ok') throw new Error('unreadable');
    await restoreBackup(p.backup, 'replace');
    expect((await db.records.toArray()).map((r) => r.data.learning)).toEqual(['Consultant’s tip']);
  });

  it('a deleted recording leaves Drive too (into its bin)', async () => {
    await device();
    await db.notes.put({ id: 'n1', createdAt: 'x', updatedAt: '', transcript: '', status: 'unprocessed', tags: [], createdRecordIds: [], kind: 'voice', audioId: 'a1' });
    await db.audio.put({ id: 'a1', noteId: 'n1', mime: 'audio/mp4', createdAt: '2026-12-01T00:00:00Z', blob: new Blob(['x']) });
    await connectDrive(link);
    expect(g.live('Recordings and files')).toHaveLength(1);
    await deleteNote('n1');
    await syncNow();
    expect(g.live('Recordings and files')).toHaveLength(0);
  });
});

describe('going back to an earlier version', () => {
  it('restores what was there, moves newer entries to Trash, can itself be undone, and is not undone by sync', async () => {
    const a = await device();
    const r = await createRecord('case', c({ notes: 'good' }));
    const v1 = (await takeSnapshot('manual'))!;
    await connectDrive(link);
    const b = await device();
    await connectDrive(link);
    on(a);
    await wait();
    await updateRecord(r.id, { data: { notes: 'mistake' } });
    const extra = await createRecord('case', c({ procedure: 'DHS' }));
    await syncNow();
    const sum = await goBackTo(await readSnapshot(v1.id));
    expect(sum).toEqual({ changedBack: 1, movedToTrash: 1 });
    await syncNow();
    on(b);
    await syncNow();
    expect((await db.records.get(r.id))?.data.notes).toBe('good');
    expect((await db.records.get(extra.id))?.deletedAt).toBeTruthy();
    on(a);
    const undo = (await db.snapshots.toArray()).sort((x, y) => y.t - x.t).find((s) => s.count === 2)!;
    await goBackTo(await readSnapshot(undo.id));
    expect((await db.records.get(r.id))?.data.notes).toBe('mistake');
    expect((await db.records.get(extra.id))?.deletedAt).toBeNull();
  });
});

describe('connection details', () => {
  it('accepts only script addresses and survives being copied to another device', () => {
    const url = 'https://script.google.com/macros/s/AKfycb-x_1/exec';
    expect(cleanUrl(` ${url}?x=1 `)).toBe(url);
    expect(cleanUrl('https://evil.example/exec')).toBeNull();
    expect(cleanUrl('https://script.google.com/macros/s/AK/dev')).toBeNull();
    const code = linkToCode({ url, key: 'k€y' });
    expect(codeToLink(`https://me.github.io/op/#connect-${code}`)).toEqual({ url, key: 'k€y' });
    expect(codeToLink('OP1.zzz')).toBeNull();
    expect(scriptFor('abc')).toContain("var KEY = 'abc'");
  });
});
