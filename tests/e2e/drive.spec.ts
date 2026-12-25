import type { Server } from 'node:http';
import { expect, test } from '@playwright/test';
import { fakeDrive, go, onboard } from './helpers';

let d: Awaited<ReturnType<typeof fakeDrive>>;
let server: Server;
test.beforeAll(async () => { d = await fakeDrive(); server = d.server; });
test.afterAll(() => void server.close());

test('connect Drive, save by itself, add a second device, go back to an earlier version', async ({ page, browser, context }) => {
  test.setTimeout(180_000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await onboard(page);
  const add = async (p: typeof page, name: string) => {
    await go(p, 'cases');
    await p.getByRole('button', { name: 'Add case' }).click();
    await p.getByLabel('Procedure *').fill(name);
    await p.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(p.getByRole('button', { name: new RegExp(name) }).first()).toBeVisible();
  };
  await add(page, 'PFNA');
  await go(page, 'backup');
  await page.getByRole('button', { name: 'Connect Google Drive' }).click();
  await page.getByRole('button', { name: 'Copy the script' }).click();
  const script = await page.evaluate(() => navigator.clipboard.readText());
  d.setKey(/var KEY = '([^']+)'/.exec(script)![1]);
  await page.getByLabel('Web app URL').fill('https://example.com/exec');
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(page.getByText('That isn’t the right address')).toBeVisible();
  await page.getByLabel('Web app URL').fill(d.url);
  await page.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(page.getByText('In Google Drive, just now').first()).toBeVisible();
  expect(d.google().live('Versions')).toHaveLength(1);

  // second device, from the QR link
  await page.getByRole('button', { name: 'Add another device' }).click();
  await expect(page.getByRole('img', { name: /QR code/ })).toBeVisible();
  await page.getByRole('button', { name: 'Copy the connection code' }).click();
  const code = await page.evaluate(() => navigator.clipboard.readText());
  await page.getByRole('button', { name: 'Close' }).click();
  const two = await (await browser.newContext()).newPage();
  await two.goto('/#connect-' + code);
  expect(two.url()).not.toContain('OP1'); // the secret leaves the address bar at once
  await two.getByRole('dialog').getByRole('button', { name: 'Connect', exact: true }).click();
  await two.getByRole('heading', { name: 'Backup', exact: true }).waitFor();
  await go(two, 'cases');
  await expect(two.getByRole('button', { name: /PFNA/ })).toBeVisible();

  // a change on the second device saves by itself, and the first one picks it up
  await add(two, 'Zebra osteotomy');
  await expect.poll(() => d.google().live('Versions').at(-1)!.bytes.toString().includes('"Zebra osteotomy"'), { timeout: 90_000 }).toBe(true);
  await go(page, 'backup');
  await page.getByRole('button', { name: 'Save now' }).click();
  await go(page, 'cases');
  await expect(page.getByRole('button', { name: /Zebra osteotomy/ })).toBeVisible();

  // versions
  await go(page, 'backup');
  await page.getByRole('button', { name: /^Show all/ }).click();
  await page.getByRole('button', { name: /^Go back to the version/ }).last().click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Go back' }).click();
  await expect(page.getByText(/1 moved to Trash/)).toBeVisible();
  await go(page, 'cases');
  await expect(page.getByRole('button', { name: /Zebra osteotomy/ })).toHaveCount(0);

  // both devices lost: a new one gets everything back from the script's own key and address
  const three = await (await browser.newContext()).newPage();
  await three.goto('/');
  await three.getByRole('button', { name: 'Skip and look around' }).click();
  await go(three, 'backup');
  await three.getByRole('button', { name: 'Connect Google Drive' }).click();
  await three.getByRole('tab', { name: 'I have a connection code' }).click();
  await three.getByRole('button', { name: 'My other device is gone' }).click();
  await three.getByLabel('The var KEY line').fill(/var KEY = '[^']+';/.exec(script)![0]);
  await three.getByLabel('Web app URL').fill(d.url);
  await three.getByRole('button', { name: 'Connect', exact: true }).click();
  await expect(three.getByText('In Google Drive, just now').first()).toBeVisible();
  await go(three, 'cases');
  await expect(three.getByRole('button', { name: /PFNA/ })).toBeVisible();
  await go(three, 'settings');
  await expect(three.getByLabel('Full name')).toHaveValue('Dr Test Surgeon');
});
