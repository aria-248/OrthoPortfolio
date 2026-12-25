import { isDarkMode, DEFAULT_SETTINGS } from '@/domain/settings';
import { dailyCheckinDue, inQuietHours, weeklyReview } from '@/services/notifications/reminders';
import { scanForIdentifiers } from '@/services/privacy';
import { offerNumbers } from '@/services/stats';
import { search } from '@/services/search';
import { recordsToCSV, csvCell } from '@/services/export/csv';
import { buildReportHTML } from '@/services/export/report';
import { MODULES } from '@/domain/modules';
import type { ProRecord } from '@/domain/types';

const rec = (type: ProRecord['type'], data: ProRecord['data'], over: Partial<ProRecord> = {}): ProRecord => ({ id: Math.random().toString(36), type, data, tags: [], createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', ...over });

describe('themes', () => {
  it('resolves light, dark and system (including a host frame theme)', () => {
    expect(isDarkMode('dark', null, false)).toBe(true);
    expect(isDarkMode('light', 'dark', true)).toBe(false);
    expect(isDarkMode('system', null, true)).toBe(true);
    expect(isDarkMode('system', 'light', true)).toBe(false);
    expect(isDarkMode('system', 'dark', false)).toBe(true);
  });
});

describe('reminder preferences', () => {
  const r = { ...DEFAULT_SETTINGS.reminders, enabled: true, dailyTime: '20:00', days: [1, 2, 3, 4, 5], quietStart: '22:30', quietEnd: '07:00' };
  const mon2030 = new Date(2026, 11, 14, 20, 30); // Monday
  it('shows the daily check-in only when enabled, on chosen days, after the time and outside quiet hours', () => {
    expect(dailyCheckinDue(r, {}, mon2030)).toBe(true);
    expect(dailyCheckinDue({ ...r, enabled: false }, {}, mon2030)).toBe(false);
    expect(dailyCheckinDue(r, {}, new Date(2026, 11, 14, 19, 0))).toBe(false);
    expect(dailyCheckinDue(r, {}, new Date(2026, 11, 13, 20, 30))).toBe(false); // Sunday not chosen
    expect(dailyCheckinDue(r, {}, new Date(2026, 11, 14, 23, 0))).toBe(false); // quiet hours
    expect(dailyCheckinDue(r, { skippedOn: '2026-12-14' }, mon2030)).toBe(false);
    expect(dailyCheckinDue(r, { doneOn: '2026-12-14' }, mon2030)).toBe(false);
    expect(dailyCheckinDue(r, { snoozedUntil: new Date(2026, 11, 14, 21, 0).toISOString() }, mon2030)).toBe(false);
    expect(inQuietHours(r, new Date(2026, 11, 14, 6, 0))).toBe(true);
  });
  it('weekly review lists unverified cases and stale research, and does not nag new users', () => {
    const now = new Date(2026, 11, 14, 9);
    const w = weeklyReview([rec('case', { date: '2026-12-10', procedure: 'DHS' }, { createdAt: new Date(2026, 11, 13).toISOString() }), rec('research', { title: 'X', stage: 'Writing' }, { updatedAt: '2026-10-01T00:00:00Z' })], now);
    expect(w.pendingVerification).toBe(1);
    expect(w.staleResearch).toHaveLength(1);
    expect(w.daysWithoutEntries).toHaveLength(5); // the last 7 days minus Sunday minus the day with a case
    expect(w.daysWithoutEntries).not.toContain('2026-12-10');
    const fresh = weeklyReview([rec('case', { date: '2026-12-13', procedure: 'DHS' }, { createdAt: new Date(2026, 11, 13).toISOString() })], now);
    expect(fresh.daysWithoutEntries).toHaveLength(0);
  });
});

describe('privacy safeguards', () => {
  it('flags likely patient identifiers', () => {
    const f = scanForIdentifiers('Patient Ramesh Kumar, UHID 20231234, phone 9876543210, lives at 12 MG Road');
    const kinds = f.map((x) => x.kind);
    expect(kinds).toEqual(expect.arrayContaining(['name', 'identifier', 'phone', 'address']));
  });
  it('lets ordinary professional text through', () => {
    expect(scanForIdentifiers('Did a PFNA for an intertrochanteric fracture under Dr Rao on 12/03/2026. Attended the AO trauma course 2026.')).toEqual([]);
  });
});

describe('finance estimates', () => {
  it('computes take-home, savings and payback from the user’s own numbers', () => {
    const n = offerNumbers({ grossAnnual: 60000, taxAnnual: 12000, housingMonthly: 1500, transportMonthly: 200, insuranceMonthly: 100, otherMonthly: 700, relocationCosts: 5000, registrationCosts: 1000, fxToHome: 100 });
    expect(n.monthlyTakeHome).toBe(4000);
    expect(n.monthlyExpenses).toBe(2500);
    expect(n.monthlySavings).toBe(1500);
    expect(n.annualSavings).toBe(18000);
    expect(n.paybackMonths).toBe(4);
    expect(n.home?.annualSavings).toBe(1800000);
    expect(offerNumbers({ grossAnnual: 10000, housingMonthly: 2000, relocationCosts: 100 }).paybackMonths).toBeNull();
  });
});

describe('search and exports', () => {
  const records = [
    rec('case', { date: '2026-12-01', procedure: 'PFNA', supervisor: 'Dr Rao', institution: 'City General' }),
    rec('cpd', { name: 'AO Trauma Basic course', date: '2026-08-01' }),
    rec('publication', { title: 'PFNA outcomes', status: 'Published', journal: 'J Demo', publicationDate: '2026-05-01', doi: '10.1/x' }),
  ];
  it('finds by procedure, supervisor, hospital, course and date', () => {
    expect(search('pfna', records, [], []).map((h) => h.type)).toEqual(expect.arrayContaining(['case', 'publication']));
    expect(search('rao', records, [], [])[0].type).toBe('case');
    expect(search('city general', records, [], [])).toHaveLength(1);
    expect(search('ao trauma', records, [], [])[0].type).toBe('cpd');
    expect(search('2026-12', records, [], [])[0].type).toBe('case');
    expect(search('pfna', records, [], [], { types: ['publication'] })).toHaveLength(1);
  });
  it('writes safe CSV and escaped printable reports', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    const csv = recordsToCSV([records[0]], MODULES.case.fields);
    expect(csv.split('\r\n')[0]).toContain('Operation date');
    const html = buildReportHTML({ title: 'CV', sections: ['publications', 'logbook'], records: [...records, rec('case', { date: '2026-01-01', procedure: '<script>alert(1)</script>' })], settings: DEFAULT_SETTINGS });
    expect(html).not.toContain('<script>alert');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('PFNA outcomes');
  });
});
