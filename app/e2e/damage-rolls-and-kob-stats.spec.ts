import { expect, test, type Page } from '@playwright/test';
import { pageScrollsSideways } from './fixtures';

const seedStorage = (page: Page, key: string, characters: unknown[]) =>
  page.addInitScript(({ name, list }) => {
    localStorage.setItem('dnd-dice-preferences', JSON.stringify({ state: { show3dDice: false }, version: 0 }));
    localStorage.setItem(name, JSON.stringify({ state: { characters: list, syncMeta: {}, pendingDeletes: [] }, version: 0 }));
  }, { name: key, list: characters });

const fighter = {
  id: 'fighter', name: 'Bren', speciesId: 'basic-rules-2014-human', backgroundId: '',
  classes: [{ classId: 'basic-rules-2014-fighter', level: 1, hitDiceUsed: 0 }],
  abilityScores: { strength: 16, dexterity: 10, constitution: 14, intelligence: 10, wisdom: 10, charisma: 10 },
  abilityScoreBonuses: { strength: 0 }, hp: { current: 0, maximum: 12, temporary: 0 },
  features: [], feats: [], spells: [], currency: {},
  equipment: [{ equipmentId: 'basic-rules-2014-longsword', quantity: 1, equipped: true }],
  proficiencies: { skills: [], saves: [], tools: [], languages: [], armor: [], weapons: ['Martial weapons'] },
  createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
};

test('the damage cell rolls, and so does the two-handed line', async ({ page }) => {
  await seedStorage(page, 'dnd-character-storage', [fighter]);
  await page.goto('/character/fighter');
  await page.getByRole('button', { name: /^1d8\+3 slashing$/ }).click();
  await expect(page.getByText('Longsword damage')).toBeVisible();
  await expect(page.getByText(/^d8: \d$/)).toBeVisible();
  await page.getByRole('button', { name: /^1d10\+3 slashing \(two-handed\)$/ }).click();
  await expect(page.getByText(/^d10: \d+$/)).toBeVisible();
});

test('damage at 0 hit points marks a failed death save', async ({ page }) => {
  await seedStorage(page, 'dnd-character-storage', [fighter]);
  await page.goto('/character/fighter');
  await page.getByLabel('Amount').fill('3');
  await page.getByRole('button', { name: 'Damage', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Failures 1' })).toHaveAttribute('aria-pressed', 'true');
});

for (const age of ['child', 'teen', 'adult']) {
  test(`every stat name stays on one line on a sheet aged ${age}`, async ({ page }) => {
    await seedStorage(page, 'kids-on-bikes-storage', [{
      id: 'kid', systemId: 'kids-on-bikes', schemaVersion: 1, firstName: 'Max', lastName: '', age,
      createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    }]);
    await page.goto('/kob/character/kid');
    const names = page.locator('label[for^="kob-stat-"]');
    await expect(names).toHaveCount(6);
    await expect(page.getByText('+1 from age')).toHaveCount(2);
    const fits = await names.evaluateAll((nodes) => nodes.map((node) => {
      const range = document.createRange();
      range.selectNodeContents(node);
      const inside = node.getBoundingClientRect().right <= (node.parentElement?.getBoundingClientRect().right ?? 0) + 1;
      return range.getClientRects().length === 1 && inside;
    }));
    expect(fits).toEqual([true, true, true, true, true, true]);
    await expect.poll(() => pageScrollsSideways(page)).toBe(false);
  });
}

test('the equipment list opens with a page of items and grows on request', async ({ page }) => {
  await page.goto('/builder/equipment');
  const cards = page.getByRole('button', { name: 'Add Equipment', exact: true });
  await expect(cards).toHaveCount(60);
  await page.getByRole('button', { name: /^Show more/ }).click();
  await expect(cards).toHaveCount(120);
});
