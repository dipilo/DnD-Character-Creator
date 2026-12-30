import { expect, test, type Page } from '@playwright/test';

const seedBuilder = async (page: Page, classId: string, subclassId: string, level = 3) => {
  await page.addInitScript((character) => {
    window.localStorage.setItem('dnd-character-storage', JSON.stringify({
      state: {
        characters: [character], syncMeta: { [character.id]: { version: null, dirty: true } },
        pendingDeletes: [], pendingSeats: {}, uploadPromptDismissedAt: null
      },
      version: 0
    }));
  }, {
    id: 'caster', name: 'Sly', speciesId: 'basic-rules-2024-elf', backgroundId: '',
    classes: [{ classId, subclassId, level, hitDiceUsed: 0 }],
    abilityScores: { strength: 10, dexterity: 16, constitution: 12, intelligence: 16, wisdom: 10, charisma: 10 },
    hp: { current: 20, maximum: 20, temporary: 0 },
    features: [], feats: [], spells: [], equipment: [], currency: {},
    proficiencies: { skills: [], saves: [], tools: [], languages: [], armor: [], weapons: [] },
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z'
  });
};

test('Goliath ancestries sit inside one 2024 card, each with a description', async ({ page }) => {
  await page.goto('/builder/species');
  await page.getByPlaceholder('Search species and lineages...').fill('Goliath');
  await expect(page.getByRole('button', { name: 'Cloud Giant Ancestry', exact: true })).toHaveCount(1);
  await expect(page.getByText(/^Goliath; /)).toHaveCount(0);
  await expect(page.getByText(/Cloud's Jaunt/).first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false);
});

test('Tiefling legacies are described by what each one grants', async ({ page }) => {
  await page.goto('/builder/species');
  await page.getByPlaceholder('Search species and lineages...').fill('Tiefling');
  await expect(page.getByRole('button', { name: 'Abyssal Legacy', exact: true })).toHaveCount(1);
  await expect(page.getByText(/Resistance to Poison damage/).first()).toBeVisible();
  await expect(page.getByText(/Legacy from Player's Handbook/)).toHaveCount(0);
});

for (const [name, classId, subclassId] of [
  ['2024', 'basic-rules-2024-rogue', 'phb-2024-rogue-arcane-trickster'],
  ['2014', 'rogue', 'arcane-trickster'],
]) {
  test(`a ${name} Arcane Trickster has slots, a save DC and Wizard spells to pick`, async ({ page }) => {
    await seedBuilder(page, classId, subclassId);
    await page.goto('/character/caster');
    await page.getByRole('tab', { name: 'Spells' }).click();
    await expect(page.getByText(/DC 13/).first()).toBeVisible();

    await page.getByRole('button', { name: /edit/i }).first().click();
    await page.waitForURL(/builder/);
    await page.getByRole('link', { name: /Spells/ }).or(page.getByRole('button', { name: /Spells/ })).first().click();
    // Mage Hand comes with the subclass, so it is not one of the two cantrips to pick.
    await expect(page.getByText('0 / 2', { exact: true })).toHaveCount(1);
    await expect(page.getByText('0 / 3', { exact: true })).toHaveCount(1);
    await expect(page.getByText('Mage Hand', { exact: true }).first()).toBeVisible();
    await page.getByPlaceholder(/search spells/i).fill('Minor Illusion');
    await expect(page.getByText('Minor Illusion').first()).toBeVisible();
  });
}
