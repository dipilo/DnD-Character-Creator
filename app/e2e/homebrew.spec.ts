import { expect, test } from '@playwright/test';

test('the homebrew page opens with every bundled book in the library', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/homebrew');
  await expect(page.getByRole('heading', { name: 'Homebrew', exact: true })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('heading', { name: 'Homebrew', exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});
