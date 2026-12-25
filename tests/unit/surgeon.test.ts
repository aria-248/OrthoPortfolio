import { DEFAULT_SETTINGS } from '@/domain/settings';
import type { ProRecord } from '@/domain/types';
import { againFrom, caseStep, iscpCode, lookBack, milestones, progressByProcedure, usuals } from '@/services/journey';
import { dailyReminderICS, datesICS, todosICS } from '@/services/calendar';
import { buildSnapshot, snapshotPDF } from '@/services/export/snapshot';
import { groupTodos, todoReminders } from '@/services/todo';
import { buildReport, buildReportHTML, buildSignOff } from '@/services/export/report';
import { toPDF } from '@/services/export/doc';
import { extractRules } from '@/services/extraction/rules';
import { ctx, values } from './helpers';

let i = 0;
const kase = (data: ProRecord['data']): ProRecord => ({ id: `c${i++}`, type: 'case', data, tags: [], createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' });
const cases = [
  kase({ date: '2025-12-24', procedure: 'PFNA', role: 'Observer' }),
  kase({ date: '2025-12-26', procedure: 'PFNA', role: 'First assistant', supervisor: 'Dr Rao' }),
  kase({ date: '2026-06-01', procedure: 'PFNA', role: 'Primary surgeon under direct supervision', trainer: 'Scrubbed with me' }),
  kase({ date: '2026-11-01', procedure: 'PFNA', role: 'Primary surgeon', trainer: 'In the hospital' }),
  kase({ date: '2026-11-02', procedure: 'PFNA', role: 'Primary surgeon', supervision: 'Indirect supervision' }),
  kase({ date: '2026-11-03', procedure: 'DHS' }),
];

describe('progress', () => {
  it('counts each step of involvement and never guesses a missing role', () => {
    const [pfna, dhs] = progressByProcedure(cases);
    expect(pfna).toMatchObject({ procedure: 'PFNA', total: 5, counts: [1, 1, 2, 1], noRole: 0, first: '2025-12-24', last: '2026-11-02' });
    expect(dhs).toMatchObject({ noRole: 1, counts: [0, 0, 0, 0] });
    expect(caseStep(cases[4])).toBe(2);
  });
  it('finds first times, and brings one back near its anniversary', () => {
    expect(milestones(cases).map((m) => [m.date, m.step])).toEqual([['2025-12-26', 1], ['2026-06-01', 2], ['2026-11-01', 3]]);
    expect(lookBack(cases, new Date(2026, 11, 24))).toMatchObject({ title: 'A year ago, you assisted in your first PFNA', detail: 'with Dr Rao' });
    expect(lookBack([], new Date())).toBeNull();
  });
  it('offers usual operations without copying anything about the individual case', () => {
    const u = usuals(cases, new Date(2026, 11, 24));
    expect(u[0]).toMatchObject({ procedure: 'PFNA', role: 'Primary surgeon', count: 2 });
    expect(againFrom(kase({ date: '2026-01-01', procedure: 'PFNA', outcome: 'Complication', notes: 'x', verification: 'Verified by department' }))).toEqual({ procedure: 'PFNA' });
  });
});

describe('logbook formats', () => {
  it('uses UK codes only when the trainer’s place is known', () => {
    expect(cases.map(iscpCode)).toEqual(['O', 'A', 'S-TS', 'P', null, null]);
    const d = buildReport({ title: 'Logbook', sections: ['logbook'], records: cases, settings: { ...DEFAULT_SETTINGS, logbookFormat: 'iscp' } });
    const t = d.sections[0].blocks.find((b) => b.kind === 'table')!;
    expect(t.kind === 'table' && t.head).toEqual(['Procedure', 'O', 'A', 'S-TS', 'S-TU', 'P', 'Not coded', 'Total']);
    expect(t.kind === 'table' && t.rows[0]).toEqual(['PFNA', '1', '1', '1', '0', '1', '1', '5']);
    expect(t.kind === 'table' && t.rows.at(-1)).toEqual(['Total', '1', '1', '1', '0', '1', '2', '6']);
  });
  it('makes a New Zealand style summary, a sign-off sheet and a real PDF', async () => {
    const html = buildReportHTML({ title: 'x', sections: ['logbook'], records: cases, settings: { ...DEFAULT_SETTINGS, logbookFormat: 'mcnz' } });
    expect(html).toContain('Assistant surgeon or supervising a junior');
    const doc = buildSignOff(cases.slice(1, 3), 'Dr Rao', DEFAULT_SETTINGS);
    expect(doc.title).toContain('Dr Rao');
    const pdf = await toPDF(doc);
    expect(pdf.size).toBeGreaterThan(5000);
  }, 20000);
});

describe('calendar', () => {
  it('writes a repeating reminder and all-day dates', () => {
    const ics = dailyReminderICS('20:15', [1, 3, 5], 'https://me.github.io/op/', new Date(2026, 11, 24));
    expect(ics).toContain('DTSTART:20261225T201500');
    expect(ics).toContain('RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR');
    expect(ics.split('\r\n').every((l) => l.length <= 75)).toBe(true);
    expect(datesICS([{ date: '2026-12-31', title: 'Apply; now' }])).toMatch(/DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101\r\nSUMMARY:Apply\\; now/);
  });
});

describe('plans and trainer position from speech', () => {
  it('a future operation becomes a plan, never a logbook entry', () => {
    const { drafts } = extractRules('Tomorrow I will assist in a TKR with Dr Rao. Today I did a DHS as primary surgeon, consultant was scrubbed.', ctx());
    expect(drafts.map((d) => d.type)).toEqual(['plan', 'case']);
    expect(values(drafts[0])).toMatchObject({ date: '2026-12-14', procedure: 'TKR', role: 'Assistant' });
    expect(values(drafts[1])).toMatchObject({ date: '2026-12-13', trainer: 'Scrubbed with me' });
    expect(extractRules('Did a DHS as primary surgeon.', ctx()).drafts[0].fields.trainer).toBeUndefined();
  });
});

it('a CV leaves out empty headings and anything that has not happened yet', () => {
  const at = '2020-01-01T00:00:00Z';
  const cpd = (id: string, date: string) => ({ id, type: 'cpd', createdAt: at, updatedAt: at, tags: [], data: { name: id, date, durationHours: 3 } }) as never;
  const m = buildReport({ title: 'CV', sections: ['cpd', 'achievements'], records: [cpd('past', '2020-01-01'), cpd('booked', '2999-01-01')], settings: DEFAULT_SETTINGS });
  expect(m.sections.map((x) => x.heading)).toEqual(['Continuing professional development']);
  expect(m.sections[0].blocks[0]).toMatchObject({ text: '1 activity · 3 hours' });
  expect(JSON.stringify(m)).not.toContain('booked');
});

describe('to-do list', () => {
  const now = new Date(2026, 11, 25, 9, 30);
  const todo = (title: string, due?: string, time?: string, status = 'Open') => ({ id: title, type: 'task', createdAt: 'x', updatedAt: 'x', tags: [], data: { title, due, time, status } }) as unknown as ProRecord;
  const list = [todo('later', '2027-02-01'), todo('b', '2026-12-25', '14:00'), todo('a', '2026-12-25', '09:00'), todo('old', '2026-12-20'), todo('any'), todo('tom', '2026-12-26'), todo('done', '2026-12-25', '', 'Done')];
  const on = { ...DEFAULT_SETTINGS.reminders, todo: true };
  it('groups by day', () => {
    expect(groupTodos(list, now).map((g) => [g.label, g.items.map((t) => t.id)])).toEqual([['From earlier', ['old']], ['Today', ['a', 'b']], ['Tomorrow', ['tom']], ['Later', ['later']], ['Any time', ['any']]]);
  });
  it('reminds once, only when switched on and only when it is time', () => {
    expect(todoReminders(list, DEFAULT_SETTINGS.reminders, {}, now)).toEqual([]);
    const first = todoReminders(list, on, {}, now);
    expect(first.map((x) => x.id)).toEqual(['summary', 'a']);
    expect(first[0]).toMatchObject({ title: '2 things to do today', body: 'a\nb' });
    const st = { todoShown: { on: '2026-12-25', ids: ['summary', 'a'] } };
    expect(todoReminders(list, on, st, now)).toEqual([]);
    expect(todoReminders(list, on, st, new Date(2026, 11, 25, 14, 1)).map((x) => x.id)).toEqual(['b']);
    expect(todoReminders(list, on, st, new Date(2026, 11, 25, 7, 0))).toEqual([]);
  });
  it('goes to the calendar with a steady id', () => {
    const ics = todosICS([{ id: 'q1', date: '2026-12-31', time: '14:05', title: 'Call' }, { id: 'q2', date: '2026-12-31', title: 'Pay fee' }]);
    expect(ics).toContain('UID:q1@orthoportfolio\r\nDTSTART:20261231T140500');
    expect(ics).toContain('DTSTART:20261231T140500');
    expect(ics).toContain('DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101');
  });
});

describe('snapshot', () => {
  it('counts only what has happened, and says so when it is demo data', async () => {
    const rec = (type: string, data: object, isDemo?: boolean) => ({ id: Math.random().toString(), type, createdAt: 'x', updatedAt: 'x', tags: [], data, isDemo }) as unknown as ProRecord;
    const all = [...cases, rec('cpd', { name: 'Past', date: '2026-01-02', durationHours: 3 }), rec('cpd', { name: 'Booked', date: '2999-01-01', durationHours: 8 }), rec('publication', { title: 'Not out', status: 'Submitted', publicationDate: '2026-01-01' }), rec('case', { date: '2026-01-01', procedure: 'Demo op' }, true)];
    const m = buildSnapshot(all, DEFAULT_SETTINGS);
    expect(m.numbers).toEqual([['6', 'operations'], ['3', 'as operating surgeon'], ['3', 'hours of CPD']]);
    expect(JSON.stringify(m)).not.toMatch(/Booked|Not out|Demo op/);
    expect(m.demo).toBe(false);
    expect(buildSnapshot([all.at(-1)!], DEFAULT_SETTINGS).demo).toBe(true);
    const long = 'A long title about cephalomedullary nailing in unstable fractures of the proximal femur';
    const many = ['achievement', 'audit', 'teaching', 'cpd', 'document', 'research', 'publication'].flatMap((t) => Array.from({ length: 9 }, () => rec(t, { title: long, name: long, date: '2026-02-01', publicationDate: '2026-02-01', status: 'Published', stage: 'Writing', journal: 'Indian Journal of Orthopaedics', issuer: 'State University' })));
    const ops = Array.from({ length: 40 }, (_, i) => kase({ date: '2026-02-02', procedure: `Procedure ${i}`, region: ['Hip', 'Knee', 'Hand'][i % 3], role: 'Observer' }));
    const full = buildSnapshot([...many, ...ops], { ...DEFAULT_SETTINGS, profile: { ...DEFAULT_SETTINGS.profile, fullName: 'Dr A', title: 'Consultant', qualifications: 'MBBS, MS (Orth)', institution: 'City Hospital' } });
    for (const x of [m, full]) expect((await (await snapshotPDF(x)).text()).match(/\/Type \/Page\b(?!s)/g)).toHaveLength(1);
  }, 20000);
});
