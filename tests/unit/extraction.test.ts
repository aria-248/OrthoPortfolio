import { db } from '@/db/db';
import { createRecord } from '@/db/repo';
import { commitDrafts } from '@/services/extraction/commit';
import { fenceDraft } from '@/services/extraction';
import { detectRole, extractRules } from '@/services/extraction/rules';
import type { Draft } from '@/domain/types';
import { ctx, values } from './helpers';

const EX1 =
  'Today I performed two surgeries. One was a DHS for an intertrochanteric fracture. I was the primary surgeon under supervision. The second was a tibial interlocking nail where I assisted. I also attended the departmental trauma audit meeting.';
const EX2 = 'Started reading papers on ACL reconstruction. Discussed a possible retrospective study with my HOD. Also attended an online orthopaedic webinar.';

describe('voice → structured records', () => {
  it('splits the spec example into two cases and an audit', () => {
    const { drafts } = extractRules(EX1, ctx());
    expect(drafts.map((d) => d.type)).toEqual(['case', 'case', 'audit']);
    const [dhs, nail, audit] = drafts.map(values);
    expect(dhs).toMatchObject({ procedure: 'DHS', diagnosis: 'intertrochanteric fracture', role: 'Primary surgeon', date: '2026-12-13', subspecialty: 'Trauma' });
    expect(nail).toMatchObject({ procedure: 'Tibial interlocking nail', role: 'Assistant' });
    expect(audit).toMatchObject({ title: 'Departmental trauma audit meeting', involvement: 'Attended' });
    // supervision level was not said, so it is asked, not guessed
    expect(dhs.supervision).toBeUndefined();
    expect(drafts[0].questions.join(' ')).toMatch(/direct or indirect/i);
  });

  it('routes research and CPD activities', () => {
    const { drafts } = extractRules(EX2, ctx());
    expect(drafts.map((d) => [d.type, d.hint])).toEqual([
      ['research', 'Literature review'],
      ['research', 'Collaboration discussion'],
      ['cpd', 'Webinar'],
    ]);
    expect(values(drafts[1])).toMatchObject({ studyType: 'Retrospective study', collaborators: 'HOD', stage: 'Idea' });
    expect(values(drafts[2])).toMatchObject({ activityType: 'Webinar', mode: 'Online' });
    // ACL reconstruction was a reading topic, not an operation
    expect(drafts.some((d) => d.type === 'case')).toBe(false);
  });

  it('keeps every value tied to its source words', () => {
    const { drafts } = extractRules(EX1, ctx());
    for (const d of drafts) for (const [k, f] of Object.entries(d.fields)) if (f.source) expect(EX1.toLowerCase()).toContain(f.source.toLowerCase().trim().slice(0, 12)), expect(k).toBeTruthy();
  });

  it('never invents a role, supervisor, outcome or date', () => {
    const { drafts } = extractRules('Did a PFNA.', ctx({ profileInstitution: undefined }));
    const v = values(drafts[0]);
    expect(v.procedure).toBe('PFNA');
    expect(v.role).toBeUndefined();
    expect(v.supervisor).toBeUndefined();
    expect(v.outcome).toBeUndefined();
    expect(v.complications).toBeUndefined();
    expect(v.date).toBeUndefined();
    expect(drafts[0].questions).toEqual(expect.arrayContaining(['What was your role?', 'No date was mentioned — when was this?']));
  });

  it('asks which procedure when an operation is mentioned without one', () => {
    const { drafts } = extractRules('I performed a surgery today.', ctx());
    expect(drafts).toHaveLength(1);
    expect(values(drafts[0]).procedure).toBeUndefined();
    expect(drafts[0].questions).toContain('Which procedure was it?');
  });

  it('reads counts, supervisors, yesterday, OPD numbers and tasks', () => {
    const { drafts } = extractRules('Yesterday did two PFNAs as primary surgeon under direct supervision of Dr. Mehta. Saw about 60 patients in OPD. Remind me to send the ethics form by Friday.', ctx());
    expect(drafts.map((d) => d.type)).toEqual(['case', 'case', 'clinical', 'task']);
    expect(values(drafts[0])).toMatchObject({ date: '2026-12-12', role: 'Primary surgeon under direct supervision', supervision: 'Direct supervision', supervisor: 'Dr Mehta' });
    expect(values(drafts[2])).toMatchObject({ activityType: 'OPD', count: 60 });
    expect(values(drafts[3])).toMatchObject({ title: 'Send the ethics form by Friday', due: '2026-12-18', area: 'Research' });
  });

  it('turns a follow-up remark into a follow-up draft, not a new operation', () => {
    const { drafts } = extractRules('Reviewed the DHS patient in clinic, fracture has united.', ctx());
    expect(drafts[0].type).toBe('followup');
    expect(values(drafts[0]).union).toBe('United');
    expect(values(drafts[0]).outcome).toBeUndefined();
  });

  it('classifies surgical roles', () => {
    const r = (s: string) => detectRole(s)?.role?.value;
    expect(r('I was first assistant')).toBe('First assistant');
    expect(r('as second assistant')).toBe('Second assistant');
    expect(r('I assisted')).toBe('Assistant');
    expect(r('primary surgeon under indirect supervision')).toBe('Primary surgeon under indirect supervision');
    expect(r('I operated independently')).toBe('Primary surgeon');
    expect(r('I observed the case')).toBe('Observer');
    expect(r('I performed the surgery')).toBeUndefined();
  });
});

describe('committing reviewed drafts', () => {
  const draft = (over: Partial<Draft>): Draft => ({ id: crypto.randomUUID(), type: 'case', fields: {}, sourceText: 'x', questions: [], confidence: 0.9, decision: 'accepted', extractor: 'test', ...over });

  it('saves only accepted drafts and keeps the note', async () => {
    const note = { id: 'n1', createdAt: '2026-12-13T10:00:00Z', updatedAt: '2026-12-13T10:00:00Z', transcript: EX1, status: 'awaiting_review' as const, tags: [], createdRecordIds: [], kind: 'voice' as const };
    await db.notes.put(note);
    const { drafts } = extractRules(EX1, ctx());
    drafts[0].decision = 'accepted';
    drafts[1].decision = 'rejected';
    drafts[2].decision = 'accepted';
    const res = await commitDrafts(note, drafts);
    expect(res.created.map((r) => r.type)).toEqual(['case', 'audit']);
    expect(res.created[0].origin?.noteId).toBe('n1');
    expect(res.created[0].fieldMeta?.procedure?.source).toBe('DHS');
    const n = await db.notes.get('n1');
    expect(n?.status).toBe('converted');
    expect(n?.transcript).toBe(EX1);
  });

  it('never silently saves an incomplete draft', async () => {
    const note = { id: 'n2', createdAt: '2026-12-13T10:00:00Z', updatedAt: '2026-12-13T10:00:00Z', transcript: 'x', status: 'awaiting_review' as const, tags: [], createdRecordIds: [], kind: 'voice' as const };
    await db.notes.put(note);
    const incomplete = draft({ fields: { procedure: { value: 'PFNA', confidence: 0.9 } } }); // no date
    const good = draft({ fields: { procedure: { value: 'DHS', confidence: 0.9 }, date: { value: '2026-12-13', confidence: 0.9 } } });
    const res = await commitDrafts(note, [incomplete, good]);
    expect(res.created).toHaveLength(1);
    expect(res.failed[0].errors.join(' ')).toMatch(/Operation date is required/);
    expect(await db.records.count()).toBe(1);
    const n = await db.notes.get('n2');
    expect(n?.status).toBe('partially_converted');
    expect(n?.pendingDrafts).toHaveLength(1);
  });

  it('requires a case for a follow-up, and adds research activity to an existing project', async () => {
    const res1 = await commitDrafts(null, [draft({ type: 'followup', fields: { date: { value: '2026-12-13', confidence: 1 }, outcome: { value: 'Positive outcome', confidence: 1 } } })]);
    expect(res1.failed).toHaveLength(1);
    const p = await createRecord('research', { title: 'PFNA outcomes', stage: 'Idea' });
    const res2 = await commitDrafts(null, [draft({ type: 'research', attachToId: p.id, fields: { activity: { value: [{ date: '2026-12-13', text: 'Read 3 papers' }], confidence: 1 } } })]);
    expect(res2.updated).toHaveLength(1);
    expect((await db.records.get(p.id))?.data.activity).toEqual([{ date: '2026-12-13', text: 'Read 3 papers' }]);
  });

  it('fences cloud suggestions that are not supported by the transcript', () => {
    const fenced = fenceDraft(
      draft({ fields: { procedure: { value: 'DHS', confidence: 0.95, source: 'DHS' }, role: { value: 'Primary surgeon', confidence: 0.9, source: 'I did it myself' }, outcome: { value: 'Positive outcome', confidence: 0.9 } } }),
      'Did a DHS today.',
    );
    expect(Object.keys(fenced.fields)).toEqual(['procedure']);
    expect(fenced.fields.procedure.confidence).toBeLessThanOrEqual(0.85);
    expect(fenced.questions.length).toBe(2);
  });
});
