import { db } from '@/db/db';
import { createRecord, deleteRecord, findDuplicates, purgeRecord, restoreRecord, updateRecord, ValidationError } from '@/db/repo';

describe('surgical case log', () => {
  it('adds, edits and deletes a case, with history', async () => {
    const c = await createRecord('case', { date: '2026-12-01', procedure: 'DHS', role: 'Primary surgeon', institution: 'City General Hospital' });
    expect(c.data.verification).toBe('Self-recorded'); // module default

    const edited = await updateRecord(c.id, { data: { diagnosis: 'Intertrochanteric fracture' } });
    expect(edited.data.diagnosis).toBe('Intertrochanteric fracture');
    expect(edited.data.procedure).toBe('DHS');

    await deleteRecord(c.id);
    expect((await db.records.get(c.id))?.deletedAt).toBeTruthy();
    await restoreRecord(c.id);
    expect((await db.records.get(c.id))?.deletedAt).toBeNull();
    await deleteRecord(c.id);
    await purgeRecord(c.id);
    expect(await db.records.get(c.id)).toBeUndefined();

    const actions = (await db.history.where('recordId').equals(c.id).toArray()).map((h) => h.action);
    expect(actions).toEqual(['created', 'edited', 'deleted', 'restored', 'deleted', 'purged']);
  });

  it('refuses a case without procedure or date', async () => {
    await expect(createRecord('case', { procedure: 'DHS' })).rejects.toBeInstanceOf(ValidationError);
    await expect(createRecord('case', { date: '2026-12-01' })).rejects.toThrow(/Procedure is required/);
    expect(await db.records.count()).toBe(0);
  });

  it('logs verification as its own audit event', async () => {
    const c = await createRecord('case', { date: '2026-12-01', procedure: 'PFNA' });
    await updateRecord(c.id, { data: { verification: 'Reviewed by supervisor', verifiedBy: 'Dr Rao' } });
    const last = await db.history.where('recordId').equals(c.id).last();
    expect(last?.action).toBe('verified');
  });

  it('deleting a case also moves its follow-ups to trash, and restores them together', async () => {
    const c = await createRecord('case', { date: '2026-12-01', procedure: 'PFNA' });
    const f = await createRecord('followup', { date: '2027-01-10', outcome: 'Pending follow-up' }, { parentId: c.id });
    await deleteRecord(c.id);
    expect((await db.records.get(f.id))?.deletedAt).toBeTruthy();
    await restoreRecord(c.id);
    expect((await db.records.get(f.id))?.deletedAt).toBeNull();
  });

  it('detects duplicate cases (same date, procedure, diagnosis, hospital)', async () => {
    await createRecord('case', { date: '2026-12-01', procedure: 'DHS', diagnosis: 'IT fracture', institution: 'City' });
    expect(await findDuplicates('case', { date: '2026-12-01', procedure: 'dhs', diagnosis: 'IT  fracture', institution: 'city' })).toHaveLength(1);
    expect(await findDuplicates('case', { date: '2026-12-02', procedure: 'DHS', diagnosis: 'IT fracture', institution: 'City' })).toHaveLength(0);
  });

  it('persists across database reconnection', async () => {
    const c = await createRecord('case', { date: '2026-12-01', procedure: 'TKR' });
    db.close();
    await db.open();
    expect((await db.records.get(c.id))?.data.procedure).toBe('TKR');
  });
});
