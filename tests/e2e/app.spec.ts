import { expect, test } from '@playwright/test';
import { go, onboard } from './helpers';

const NOTE =
  'Today I performed two surgeries. One was a DHS for an intertrochanteric fracture. I was the primary surgeon under supervision. The second was a tibial interlocking nail where I assisted. I also attended the departmental trauma audit meeting.';

test('open → speak (typed) → review → save → done, and it persists', async ({ page }) => {
  await onboard(page);
  await page.getByRole('button', { name: /^Tap and say/ }).click();
  await page.getByRole('button', { name: 'Type instead' }).click();
  await page.locator('#op-transcript').fill(NOTE);
  await page.getByRole('button', { name: 'Organise', exact: true }).click();
  await expect(page.getByRole('article')).toHaveCount(3);
  // unclear supervision is asked, not guessed
  await expect(page.getByText('Was the supervision direct or indirect?')).toBeVisible();
  await page.getByRole('button', { name: 'Direct', exact: true }).click();
  await page.getByRole('button', { name: 'Save 3 entries' }).click();
  await expect(page.getByText('3 entries saved')).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();

  await go(page, 'cases');
  await page.getByRole('button', { name: /DHS/ }).click();
  await expect(page.getByText('Primary surgeon under direct supervision').first()).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: /Tibial interlocking nail/ })).toBeVisible();

  // the original note stays in the Inbox
  await go(page, 'inbox');
  await page.getByRole('tab', { name: /Saved as entries/ }).click();
  await expect(page.getByText(/Today I performed two surgeries/)).toBeVisible();
});

test('add, edit and delete a case by hand, with undo', async ({ page }) => {
  await onboard(page);
  await go(page, 'cases');
  await page.getByRole('button', { name: 'Add case' }).click();
  await page.getByLabel('Procedure *').fill('PFNA');
  await page.getByLabel('Your role').selectOption('First assistant');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: /PFNA/ }).click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByLabel('Diagnosis or broad indication').fill('Intertrochanteric fracture');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Intertrochanteric fracture').first()).toBeVisible();
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByRole('button', { name: /PFNA/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: /PFNA/ })).toBeVisible();
});

test('warns about patient identifiers', async ({ page }) => {
  await onboard(page);
  await go(page, 'cases');
  await page.getByRole('button', { name: 'Add case' }).click();
  await page.getByLabel('Diagnosis or broad indication').fill('Patient Ramesh, UHID 20231234');
  await expect(page.getByText('This may contain patient-identifiable information')).toBeVisible();
});

test('dark and light themes', async ({ page }) => {
  await onboard(page);
  await go(page, 'settings-look');
  await page.getByRole('radio', { name: 'Dark' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.getByRole('radio', { name: 'Light' }).click();
  await expect(page.locator('html')).not.toHaveClass(/dark/);
});

test('works offline after the first visit', async ({ page, context }) => {
  await onboard(page);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload(); // let the service worker control the page
  await context.setOffline(true);
  await page.reload();
  await go(page, 'portfolio-cpd');
  await page.getByRole('button', { name: 'Add CPD activity' }).click();
  await page.getByLabel('Activity name *').fill('Offline webinar');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button', { name: /Offline webinar/ })).toBeVisible();
  await context.setOffline(false);
});

test('a planned operation becomes a logbook entry in two taps', async ({ page }) => {
  await onboard(page);
  await go(page, 'cases-plan');
  await page.getByRole('button', { name: 'Plan an operation' }).first().click();
  await page.getByLabel('Date *').fill(new Date(Date.now() - 86400_000).toLocaleDateString('en-CA'));
  await page.getByLabel('Procedure *').fill('TKR');
  await page.getByLabel('Expected role').selectOption('First assistant');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await go(page, 'today');
  await expect(page.getByRole('heading', { name: 'Did these go ahead?' })).toBeVisible();
  await page.getByRole('button', { name: 'Add to my log' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Did these go ahead?' })).toHaveCount(0);
  await go(page, 'cases');
  await expect(page.getByRole('button', { name: /TKR/ })).toBeVisible();
  // the body map leads back to the list
  await go(page, 'cases-insights');
  await expect(page.getByText('1 assisted')).toBeVisible();
});

test('makes PDFs, spreadsheets, calendar files and a backup that restores', async ({ page, browser }) => {
  await onboard(page);
  await go(page, 'cases');
  await page.getByRole('button', { name: 'Add case' }).click();
  await page.getByLabel('Procedure *').fill('PFNA');
  await page.getByLabel('Supervising consultant').fill('Dr Rao');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const get = async (name: string | RegExp) => {
    const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name }).first().click()]);
    return { name: d.suggestedFilename(), path: await d.path() };
  };
  await go(page, 'cases-signoff');
  expect((await get('Make the sheet')).name).toMatch(/^Sign-off sheet Dr Rao .*\.pdf$/);
  expect((await get('PDF summary')).name).toMatch(/\.pdf$/);
  expect((await get('Spreadsheet')).name).toMatch(/\.csv$/);
  await go(page, 'portfolio-cv');
  expect((await get('Download PDF')).name).toMatch(/Master professional CV\.pdf$/);
  await go(page, 'settings-reminders');
  expect((await get('Add to my calendar')).name).toBe('Record today.ics');
  // the always-visible button
  const file = await get('Download backup');
  const other = await (await browser.newContext()).newPage();
  await other.goto('/');
  await other.getByRole('button', { name: 'I’ve used this before' }).click();
  await other.locator('input[type=file]').setInputFiles(file.path);
  await other.getByRole('button', { name: 'Bring them in' }).click();
  await other.getByRole('button', { name: /^Tap and say/ }).waitFor();
  await go(other, 'settings-profile');
  await expect(other.getByLabel('Full name')).toHaveValue('Dr Test Surgeon');
  await go(other, 'cases');
  await expect(other.getByRole('button', { name: /PFNA/ })).toBeVisible();
});

test('PDFs work with no profile and almost nothing recorded', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Skip and look around' }).click();
  const get = async (name: string) => (await Promise.all([page.waitForEvent('download', { timeout: 20_000 }), page.getByRole('button', { name }).first().click()]))[0].suggestedFilename();
  await go(page, 'portfolio-cv');
  expect(await get('Download PDF')).toMatch(/\.pdf$/);
  await go(page, 'cases');
  await page.getByRole('button', { name: 'Add case' }).click();
  await page.getByLabel('Procedure *').fill('PFNA – café’s');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await go(page, 'cases-signoff');
  expect(await get('PDF summary')).toMatch(/\.pdf$/);
});

test('Career asks its own questions once, and nothing about it appears elsewhere', async ({ page }) => {
  await onboard(page);
  for (const h of ['today', 'cases', 'research', 'portfolio', 'settings', 'settings-home', 'settings-lists']) {
    await go(page, h);
    await expect(page.locator('main')).not.toContainText(/abroad|countr(y|ies) (interest|pathway)|destination|visa|New Zealand|working towards|aiming for/i);
  }
  await go(page, 'career');
  await page.getByRole('button', { name: 'UK', exact: true }).click();
  await page.getByLabel('What are you working towards?').fill('Trauma fellowship');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.getByText('Trauma fellowship')).toBeVisible();
  await expect(page.getByRole('button', { name: /^UK/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('tab', { name: 'Applications' })).toBeVisible();
});

test('to-do list: add for a day, tick off, delete in two steps', async ({ page }) => {
  await onboard(page);
  await go(page, 'todo');
  await page.getByLabel('New to-do').fill('Call Dr Rao');
  await page.getByRole('button', { name: 'Tomorrow', exact: true }).click();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Tomorrow' })).toBeVisible();
  await go(page, 'today');
  await page.getByRole('button', { name: 'Mark “Call Dr Rao” done' }).click();
  await expect(page.getByText('Nothing to do right now.')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await go(page, 'todo');
  await page.getByRole('button', { name: 'Show options: Call Dr Rao' }).click();
  await page.getByRole('button', { name: 'Delete: Call Dr Rao' }).click();
  await expect(page.getByText('Call Dr Rao', { exact: true })).toBeVisible();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('Call Dr Rao', { exact: true })).toHaveCount(0);
});

test('a note kept for later waits in the Inbox, slides open, and is deleted only after asking', async ({ page }) => {
  await onboard(page);
  await page.getByRole('button', { name: /^Tap and say/ }).click();
  await page.getByRole('button', { name: 'Type instead' }).click();
  await page.locator('#op-transcript').fill('Spoke to the registrar');
  await page.getByRole('button', { name: 'Save for later' }).click();
  await expect(page.getByText('1 note waiting in your Inbox')).toBeVisible();
  await go(page, 'inbox');
  const row = page.getByText('Spoke to the registrar');
  const b = (await row.boundingBox())!;
  await page.mouse.move(b.x + 120, b.y + 8);
  await page.mouse.down();
  await page.mouse.move(b.x + 60, b.y + 10, { steps: 5 });
  await page.mouse.move(b.x - 60, b.y + 10, { steps: 5 });
  await page.mouse.up();
  await page.getByRole('button', { name: /^Delete: Spoke/ }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(row).toBeVisible();
  await page.getByRole('button', { name: /^Show options: Spoke/ }).click();
  await page.getByRole('button', { name: /^Archive: Spoke/ }).click();
  await expect(page.getByText('Nothing waiting')).toBeVisible();
  await page.getByRole('tab', { name: /Archived/ }).click();
  await page.getByRole('button', { name: /^Show options: Spoke/ }).click();
  await page.getByRole('button', { name: /^Delete: Spoke/ }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expect(row).toHaveCount(0);
});

test('a case can be added by choosing from lists alone, and the snapshot downloads both ways', async ({ page }) => {
  await onboard(page);
  await page.getByRole('button', { name: 'Operation', exact: true }).click();
  const box = page.getByRole('dialog');
  await box.getByRole('button', { name: 'Show the list' }).first().click();
  await box.getByRole('option', { name: 'TKR', exact: true }).click();
  await expect(box.getByLabel('Part of the body')).toHaveValue('Knee');
  await box.getByRole('button', { name: 'Show the list' }).nth(1).click();
  await box.getByRole('option', { name: 'Primary osteoarthritis knee' }).click();
  await box.getByRole('button', { name: 'Body', exact: true }).click();
  await box.getByRole('button', { name: 'Femur', exact: true }).locator('path').nth(2).click();
  await expect(box.getByLabel('Part of the body')).toHaveValue('Femur');
  await box.getByLabel('Your role').selectOption('First assistant');
  await box.getByRole('button', { name: 'Save', exact: true }).click();
  await go(page, 'portfolio');
  await expect(page.getByRole('button', { name: 'Operations 1 entry' })).toBeVisible();
  for (const [b, ext] of [['Download PDF', 'pdf'], ['Download picture', 'png']]) {
    const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: b }).click()]);
    expect(d.suggestedFilename()).toBe(`Dr Test Surgeon snapshot.${ext}`);
  }
  await page.getByRole('button', { name: 'Operations 1 entry' }).click();
  await expect(page.getByRole('button', { name: /TKR/ })).toBeVisible();
});
