import { db } from '@/db/db';
import { createRecord, getSettings, saveSettings } from '@/db/repo';
import { createBackup, decryptText, encryptText, parseBackupText, restoreBackup } from '@/services/backup/backup';
import { nowISO } from '@/lib/util';

async function seed() {
  const s = await getSettings();
  await saveSettings({ customFields: { case: [{ key: 'cf_implant', label: 'Implant', kind: 'text', custom: true }] }, customSections: [{ id: 'sec1', label: 'Outreach camps', fields: [] }], profile: { ...s.profile, fullName: 'Dr Test' } });
  const c = await createRecord('case', { date: '2026-12-01', procedure: 'DHS', cf_implant: 'DHS 135' });
  await createRecord('custom', { title: 'Rural camp', date: '2026-11-11', sectionId: 'sec1' });
  await db.notes.put({ id: 'n1', createdAt: nowISO(), updatedAt: nowISO(), transcript: 'Did a DHS', status: 'converted', tags: [], createdRecordIds: [c.id], kind: 'voice', audioId: 'a1' });
  await db.audio.put({ id: 'a1', noteId: 'n1', blob: new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'audio/webm' }), mime: 'audio/webm', createdAt: nowISO() });
  await db.files.put({ id: 'f1', name: 'MBBS.pdf', mime: 'application/pdf', size: 3, blob: new Blob(['pdf']), createdAt: nowISO(), recordId: null });
  return c;
}

describe('backup and restore', () => {
  it('round-trips everything, including audio, files and custom fields (replace)', async () => {
    const c = await seed();
    const b = await createBackup();
    const text = JSON.stringify(b);
    await db.delete();
    await db.open();
    const parsed = await parseBackupText(text);
    expect(parsed.kind).toBe('ok');
    if (parsed.kind !== 'ok') return;
    await restoreBackup(parsed.backup, 'replace');
    expect((await db.records.get(c.id))?.data.cf_implant).toBe('DHS 135');
    expect((await getSettings()).customFields.case?.[0].key).toBe('cf_implant');
    expect((await getSettings()).customSections[0].label).toBe('Outreach camps');
    expect((await getSettings()).profile.fullName).toBe('Dr Test');
    const audio = await db.audio.get('a1');
    expect(audio?.blob.size).toBe(4);
    expect((await db.files.get('f1'))?.name).toBe('MBBS.pdf');
    expect(await db.notes.get('n1')).toBeTruthy();
  });

  it('merges without duplicating records', async () => {
    await seed();
    const b = await createBackup();
    const before = await db.records.count();
    const parsed = await parseBackupText(JSON.stringify(b));
    if (parsed.kind !== 'ok') throw new Error('bad');
    const sum = await restoreBackup(parsed.backup, 'merge');
    expect(sum.added).toBe(0);
    expect(sum.duplicatesSkipped).toBe(before);
    expect(await db.records.count()).toBe(before);
  });

  it('skips content duplicates that have a different id', async () => {
    await createRecord('case', { date: '2026-12-01', procedure: 'PFNA', institution: 'City' });
    const b = await createBackup();
    b.tables.records = b.tables.records.map((r) => ({ ...r, id: 'other-' + r.id }));
    const { checksum: _c, ...rest } = b;
    void _c;
    // re-checksum by re-creating through the normal path
    await db.records.clear();
    await createRecord('case', { date: '2026-12-01', procedure: 'PFNA', institution: 'City' });
    const sum = await restoreBackup({ ...rest, checksum: '' }, 'merge');
    expect(sum.duplicatesSkipped).toBe(1);
    expect(await db.records.count()).toBe(1);
  });

  it('rejects tampered or invalid files and changes nothing', async () => {
    await seed();
    const b = await createBackup();
    b.tables.records[0].data.procedure = 'Changed';
    const res = await parseBackupText(JSON.stringify(b));
    expect(res.kind).toBe('invalid');
    expect((await parseBackupText('not json')).kind).toBe('invalid');
    expect((await parseBackupText(JSON.stringify({ format: 'something-else' }))).kind).toBe('invalid');
  });

  it('encrypts with a password and refuses a wrong one', async () => {
    await seed();
    const json = JSON.stringify(await createBackup());
    const enc = await encryptText(json, 'correct horse');
    expect(enc).not.toContain('Dr Test');
    expect((await parseBackupText(enc)).kind).toBe('needs-password');
    await expect(decryptText(enc, 'wrong password')).rejects.toThrow(/Wrong password/);
    const ok = await parseBackupText(enc, 'correct horse');
    expect(ok.kind).toBe('ok');
    await expect(encryptText(json, 'short')).rejects.toThrow(/8 characters/);
  });
});
