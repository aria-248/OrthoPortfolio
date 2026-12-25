import { expect, test } from '@playwright/test';
import { go, onboard } from './helpers';

test('phone: navigation, record button and quick typing', async ({ page }) => {
  await onboard(page);
  await go(page, 'cases');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Research' }).click();
  await expect(page.getByRole('heading', { name: 'Research', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Record', exact: true }).click();
  await expect(page.getByRole('button', { name: /Type instead/ })).toBeVisible();
});
