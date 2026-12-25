import { LOOKS, type AppSettings, type LookKey } from '@/domain/settings';

const KEYS = ['bg', 'surface', 'raised', 'line', 'accent', 'spark'] as const;

export function lookVars(look: LookKey, dark: boolean): Record<string, string> {
  const l = LOOKS[look] ?? LOOKS.lagoon;
  return Object.fromEntries(KEYS.map((k) => [`--${k}`, l[k][dark ? 1 : 0]]));
}

export function applyAppearance(s: AppSettings, dark: boolean): void {
  const root = document.documentElement;
  root.classList.toggle('dark', dark);
  for (const [k, v] of Object.entries(lookVars(s.look, dark))) root.style.setProperty(k, v);
  root.dataset.density = s.density;
  root.dataset.font = s.fontScale;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', `rgb(${LOOKS[s.look].bg[dark ? 1 : 0].replace(/ /g, ',')})`);
  try {
    // Read by public/boot.js before the first paint next time
    localStorage.setItem('op-theme', JSON.stringify({ theme: s.theme, vars: [lookVars(s.look, false), lookVars(s.look, true)], density: s.density, fontScale: s.fontScale }));
  } catch {
    /* storage may be unavailable */
  }
}
