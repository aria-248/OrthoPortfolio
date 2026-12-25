import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { go, onboard } from './helpers';

const SCREENS = ['today', 'cases', 'cases-plan', 'cases-insights', 'cases-playbook', 'cases-signoff', 'research', 'research-publications', 'portfolio', 'portfolio-cpd', 'portfolio-documents', 'portfolio-cv', 'todo', 'career', 'career-applications', 'career-offers', 'career-exports', 'career-settings', 'inbox', 'backup', 'settings', 'settings-look', 'settings-home', 'settings-voice', 'settings-vocabulary', 'settings-lists', 'settings-tags', 'settings-custom', 'settings-reminders', 'settings-data', 'settings-privacy'];

async function withDemo(page: Page) {
  await onboard(page);
  await go(page, 'settings-data');
  await page.getByRole('button', { name: 'Add demo entries' }).click();
  await expect(page.getByRole('button', { name: /^Remove \d+ demo/ })).toBeVisible();
}

for (const mode of ['light', 'dark'] as const)
  test(`every screen passes accessibility checks (${mode})`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.emulateMedia({ colorScheme: mode, reducedMotion: 'reduce' });
    await withDemo(page);
    const bad: string[] = [];
    for (const s of SCREENS) {
      await go(page, s);
      await page.waitForTimeout(250);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
      for (const v of r.violations) bad.push(`${s}: ${v.id} ×${v.nodes.length} ${v.nodes[0].html.slice(0, 140)} ${v.nodes[0].failureSummary?.split('\n')[1] ?? ''}`);
    }
    expect(bad).toEqual([]);
  });

test('nothing spills sideways on any screen, from small phones to laptops', async ({ page }) => {
  test.setTimeout(240_000);
  await withDemo(page);
  const bad: string[] = [];
  for (const [w, font] of [[320, 'md'], [360, 'xl'], [390, 'md'], [768, 'md'], [1024, 'lg']] as const) {
    await page.setViewportSize({ width: w, height: 800 });
    for (const s of SCREENS) {
      await go(page, s);
      await page.evaluate((f) => void (document.documentElement.dataset.font = f), font);
      await page.waitForTimeout(80);
      const over = await page.evaluate(() => {
        const W = document.documentElement.clientWidth;
        const scrolls = (e: Element | null): boolean => !!e && (/(auto|scroll|hidden)/.test(getComputedStyle(e).overflowX) || scrolls(e.parentElement));
        return [...document.querySelectorAll('main *, nav *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > W + 1 || r.left < -1) && !e.closest('svg, .sr-only') && !scrolls(e.parentElement); }).slice(0, 2).map((e) => `${e.tagName}.${String((e as HTMLElement).className).slice(0, 60)} "${(e.textContent ?? '').slice(0, 24)}"`);
      });
      if (over.length) bad.push(`${w}px ${font} ${s}: ${over.join(' | ')}`);
    }
  }
  expect(bad).toEqual([]);
});

test('stays quick with 5,000 operations', async ({ page }) => {
  test.setTimeout(120_000);
  await onboard(page);
  await page.evaluate(async () => {
    const open = indexedDB.open('orthoportfolio');
    const db = await new Promise<IDBDatabase>((r) => (open.onsuccess = () => r(open.result)));
    const tx = db.transaction('records', 'readwrite');
    const P = ['PFNA', 'DHS', 'TKR', 'THR', 'ACL reconstruction', 'Tibial interlocking nail'];
    const R = ['Observer', 'First assistant', 'Primary surgeon'];
    for (let i = 0; i < 5000; i++) {
      const d = new Date(2016, 0, 1 + Math.floor(i * 0.75)).toLocaleDateString('en-CA');
      tx.objectStore('records').add({ id: `p${i}`, type: 'case', data: { date: d, procedure: P[i % 6], role: R[i % 3], region: 'Hip', institution: 'City', diagnosis: `Indication ${i}` }, tags: [], createdAt: d, updatedAt: d, deletedAt: null });
    }
    await new Promise((r) => (tx.oncomplete = r));
    db.close();
  });
  await page.reload();
  const time = async (hash: string, wait: string | RegExp) => {
    const t = Date.now();
    await go(page, hash);
    await page.getByText(wait).first().waitFor();
    return Date.now() - t;
  };
  const list = await time('cases', '5000 operations');
  const insights = await time('cases-insights', 'Where you operate');
  await go(page, 'cases');
  const box = page.getByRole('searchbox', { name: 'Search cases' });
  const t = Date.now();
  await box.fill('Indication 4321');
  await expect(page.getByRole('button', { name: /Indication 4321/ })).toBeVisible();
  const search = Date.now() - t;
  console.log({ list, insights, search });
  expect(Math.max(list, insights, search)).toBeLessThan(3000);
});

test('Today fits: the view, the microphone and all six buttons on a small iPhone', async ({ page }) => {
  await onboard(page);
  for (const [w, h] of [[375, 553], [390, 664], [430, 739]] as const) {
    await page.setViewportSize({ width: w, height: h });
    const nav = (await page.getByRole('navigation', { name: 'Main' }).last().boundingBox())!;
    const last = (await page.getByRole('button', { name: 'Achievement', exact: true }).boundingBox())!;
    expect(last.y + last.height, `${w}x${h}`).toBeLessThanOrEqual(nav.y);
  }
});
