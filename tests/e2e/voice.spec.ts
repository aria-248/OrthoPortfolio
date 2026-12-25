import { expect, test, type Page } from '@playwright/test';
import { onboard } from './helpers';

/** A stand-in for the browser's speech service: says one sentence shortly after it starts. */
const speech = (says: string | null, error = '') => `
  class SR { start() { this.on = true; setTimeout(() => { if (!this.on) return;
      ${error ? `this.onerror?.({ error: '${error}' }); this.onend?.();` : says ? `const r = [{ transcript: ${JSON.stringify(says)} }]; r.isFinal = true; this.onresult?.({ resultIndex: 0, results: [r] });` : ''} }, 300); }
    stop() { this.on = false; this.onend?.(); } }
  window.SpeechRecognition = window.webkitSpeechRecognition = SR;`;
const mic = (page: Page) => page.getByRole('button', { name: /^(Record|Tap and say|Start recording)/ }).first();

test('tapping the microphone straight away still turns speech into text', async ({ page }) => {
  await page.addInitScript(speech('Did a PFNA as first assistant.'));
  await onboard(page);
  await page.reload();
  await mic(page).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Start recording' }).click();
  await page.getByRole('button', { name: 'Allow', exact: true }).click();
  await expect(page.getByText('Did a PFNA as first assistant.')).toBeVisible();
  await page.getByRole('button', { name: 'Stop and review' }).click();
  await expect(page.locator('#op-transcript')).toHaveValue('Did a PFNA as first assistant.');
});

test('live text continues to entries, and is remembered next time', async ({ page }) => {
  await page.addInitScript(speech('Did a PFNA as first assistant.'));
  await onboard(page);
  for (const first of [true, false]) {
    await mic(page).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Start recording' }).click();
    if (first) await page.getByRole('button', { name: 'Allow', exact: true }).click();
    await expect(page.getByRole('dialog').getByText('Did a PFNA as first assistant.')).toBeVisible();
    await page.getByRole('button', { name: 'Stop and review' }).click();
    await page.getByRole('button', { name: 'Organise', exact: true }).click();
    await expect(page.getByText('Review suggested entries')).toBeVisible();
    await page.getByRole('button', { name: 'Close' }).first().click();
  }
});

test('the last sentence is kept when Stop is pressed right after it', async ({ page }) => {
  // like Chrome: draft words while speaking, the finished sentence only after stop
  for (const finishes of [true, false]) {
    const p = await page.context().newPage();
    await p.addInitScript(`
      class SR { start() { setTimeout(() => this.say(false, 'did a dhs as'), 100); }
        say(f, t) { const r = [{ transcript: t }]; r.isFinal = f; this.onresult?.({ resultIndex: 0, results: [r] }); }
        stop() { ${finishes ? "setTimeout(() => { this.say(true, 'Did a DHS as observer.'); this.onend?.(); }, 700)" : ''} } }
      window.SpeechRecognition = window.webkitSpeechRecognition = SR;`);
    if (finishes) await onboard(p);
    else await p.goto('/');
    await mic(p).click();
    await p.getByRole('dialog').getByRole('button', { name: 'Start recording' }).click();
    if (finishes) await p.getByRole('button', { name: 'Allow', exact: true }).click();
    await expect(p.getByText('did a dhs as')).toBeVisible();
    await p.getByRole('button', { name: 'Stop and review' }).click();
    await expect(p.locator('#op-transcript')).toHaveValue(finishes ? 'Did a DHS as observer.' : /did a DHS as/i);
  }
});

test.describe('phones', () => {
  const iPhone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
  const android = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
  const open = async (browser: import('@playwright/test').Browser, userAgent: string, script: string) => {
    const page = await (await browser.newContext({ userAgent, viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, permissions: ['microphone'] })).newPage();
    await page.addInitScript(script);
    await onboard(page);
    await mic(page).click();
    return page;
  };

  test('iPhone Home Screen app: the microphone leads to the keyboard, not to typing up a recording', async ({ browser }) => {
    const page = await open(browser, iPhone, speech('x') + 'Object.defineProperty(navigator, "standalone", { value: true });');
    await expect(page.getByText(/bottom right of the keyboard/)).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Start recording' }).click();
    await expect(page.getByLabel('Press the microphone on your keyboard and speak')).toBeFocused();
    await expect(page.locator('audio')).toHaveCount(0);
  });

  test('Android: live words work, and a failing or silent speech service offers the keyboard', async ({ browser }) => {
    const ok = await open(browser, android, speech('Assisted in a TKR.'));
    await ok.getByRole('dialog').getByRole('button', { name: 'Start recording' }).click();
    await ok.getByRole('button', { name: 'Allow', exact: true }).click();
    await expect(ok.getByText('Assisted in a TKR.')).toBeVisible();
    for (const s of [speech(null, 'network'), speech(null)]) {
      const page = await open(browser, android, s);
      await page.getByRole('dialog').getByRole('button', { name: 'Start recording' }).click();
      await page.getByRole('button', { name: 'Allow', exact: true }).click();
      await page.getByRole('button', { name: 'Use the keyboard microphone' }).click({ timeout: 15_000 });
      await expect(page.locator('#op-transcript')).toBeFocused();
    }
  });
});
