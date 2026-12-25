import { PROCEDURES } from '@/domain/seed';
import type { ExtractContext } from '@/services/extraction/rules';

export const procedures = PROCEDURES.map(([label, aliases, subspecialty, region]) => ({ label, aliases, meta: { subspecialty, region } }));
export const ctx = (over: Partial<ExtractContext> = {}): ExtractContext => ({
  today: new Date(2026, 11, 13),
  procedures,
  profileInstitution: 'City General Hospital',
  ...over,
});
export const values = (d: { fields: Record<string, { value?: unknown }> }) =>
  Object.fromEntries(Object.entries(d.fields).map(([k, v]) => [k, v.value]));
