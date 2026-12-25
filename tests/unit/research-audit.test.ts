import { db } from '@/db/db';
import { createRecord, updateRecord, ValidationError } from '@/db/repo';

describe('research projects', () => {
  it('creates a project and moves it through stages', async () => {
    const p = await createRecord('research', { title: 'Outcomes after PFNA' });
    expect(p.data.stage).toBe('Idea');
    for (const stage of ['Planning', 'Protocol', 'Ethics', 'Data collection', 'Analysis', 'Writing', 'Submitted', 'Accepted']) {
      await updateRecord(p.id, { data: { stage } });
    }
    expect((await db.records.get(p.id))?.data.stage).toBe('Accepted');
  });

  it('will not mark a project Published without a publication date and DOI/PMID/link', async () => {
    const p = await createRecord('research', { title: 'Outcomes after PFNA', stage: 'Submitted', submissionDate: '2026-10-01' });
    await expect(updateRecord(p.id, { data: { stage: 'Published' } })).rejects.toBeInstanceOf(ValidationError);
    await updateRecord(p.id, { data: { stage: 'Published', publicationDate: '2026-12-01', doi: '10.1000/demo' } });
    expect((await db.records.get(p.id))?.data.stage).toBe('Published');
  });
});

describe('publication status', () => {
  it('submitted is not published', async () => {
    const pub = await createRecord('publication', { title: 'A case report', status: 'Submitted', journal: 'J Demo' });
    expect(pub.data.status).toBe('Submitted');
    await expect(updateRecord(pub.id, { data: { status: 'Published' } })).rejects.toThrow(/publication date/);
    await expect(updateRecord(pub.id, { data: { status: 'Published', publicationDate: '2026-12-01' } })).rejects.toThrow(/DOI, PMID or link/);
    const ok = await updateRecord(pub.id, { data: { status: 'Published', publicationDate: '2026-12-01', pmid: '12345678' } });
    expect(ok.data.status).toBe('Published');
  });
});

describe('audit tracking', () => {
  it('stores multiple audit cycles', async () => {
    const a = await createRecord('audit', {
      title: 'Time to theatre',
      standard: 'Within 36 hours',
      cycles: [
        { label: 'Baseline', date: '2026-06-01', cases: 30, result: '60%' },
        { label: 'Re-audit 1', date: '2026-11-01', cases: 28, result: '82%' },
      ],
      intervention: 'Daily trauma list',
    });
    const got = await db.records.get(a.id);
    expect(got?.data.cycles).toHaveLength(2);
    expect((got?.data.cycles as { result: string }[])[1].result).toBe('82%');
  });
});
