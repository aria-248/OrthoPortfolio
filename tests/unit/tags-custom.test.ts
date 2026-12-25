import { db } from '@/db/db';
import { createRecord, deleteTag, findOrCreateTag, mergeTags, saveSettings, getSettings, ValidationError } from '@/db/repo';
import { fieldsFor } from '@/domain/modules';

describe('tags', () => {
  it('creates tags once, matches aliases, merges and deletes with reassignment', async () => {
    const tka = await findOrCreateTag('TKA');
    const tkr = await findOrCreateTag('#TKR');
    expect(await findOrCreateTag('tkr')).toEqual(tkr);
    const r1 = await createRecord('case', { date: '2026-12-01', procedure: 'TKR' }, { tags: [tka.id] });
    const r2 = await createRecord('case', { date: '2026-12-02', procedure: 'TKR' }, { tags: [tka.id, tkr.id] });

    expect(await mergeTags(tka.id, tkr.id)).toBe(2);
    expect(await db.tags.get(tka.id)).toBeUndefined();
    expect((await db.records.get(r1.id))?.tags).toEqual([tkr.id]);
    expect((await db.records.get(r2.id))?.tags).toEqual([tkr.id]); // no duplicate
    expect((await db.tags.get(tkr.id))?.aliases).toContain('TKA');
    expect((await findOrCreateTag('tka')).id).toBe(tkr.id); // alias resolves to canonical

    const other = await findOrCreateTag('arthroplasty');
    await deleteTag(tkr.id, other.id);
    expect((await db.records.get(r1.id))?.tags).toEqual([other.id]);
    await deleteTag(other.id);
    expect((await db.records.get(r1.id))?.tags).toEqual([]);
  });
});

describe('custom fields', () => {
  it('adds a custom field to a record type and saves values in it', async () => {
    const s = await getSettings();
    await saveSettings({ customFields: { ...s.customFields, case: [{ key: 'cf_implant', label: 'Implant', kind: 'text', custom: true }, { key: 'cf_n', label: 'Blood loss (ml)', kind: 'number', custom: true }] } });
    const fields = fieldsFor('case', (await getSettings()).customFields);
    expect(fields.map((f) => f.key)).toContain('cf_implant');
    const r = await createRecord('case', { date: '2026-12-01', procedure: 'DHS', cf_implant: '135° DHS', cf_n: 200 });
    expect((await db.records.get(r.id))?.data.cf_implant).toBe('135° DHS');
    await expect(createRecord('case', { date: '2026-12-01', procedure: 'PFN', cf_n: 'lots' })).rejects.toBeInstanceOf(ValidationError);
  });
});
