import { expect, test, type Page } from '@playwright/test';
import { pageScrollsSideways } from './fixtures';

const openBuilderAs = async (page: Page, classId: string, spellIds: string[], step = 'spells', equipmentIds: string[] = [], extra: Record<string, unknown> = {}) => {
  await page.addInitScript(([cls, ids, gear, more]) => {
    if (window.localStorage.getItem('dnd-character-storage')) return;
    window.localStorage.setItem('dnd-character-storage', JSON.stringify({
      state: { characters: [{
        id: 'seeded', name: 'Seeded', speciesId: 'basic-rules-2024-elf', backgroundId: '',
        classes: [{ classId: cls, level: 3, hitDiceUsed: 0 }],
        abilityScores: { strength: 10, dexterity: 12, constitution: 12, intelligence: 10, wisdom: 10, charisma: 16 },
        hp: { current: 20, maximum: 20, temporary: 0 }, features: [], feats: [], currency: {},
        equipment: gear.map((equipmentId) => ({ equipmentId, quantity: 1, equipped: false })),
        spells: ids.map((spellId) => ({ spellId, prepared: true })),
        proficiencies: { skills: [], saves: [], tools: [], languages: [], armor: [], weapons: [] },
        createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', ...more
      }], syncMeta: { seeded: { version: null, dirty: true } }, pendingDeletes: [], pendingSeats: {}, uploadPromptDismissedAt: null },
      version: 0
    }));
  }, [classId, spellIds, equipmentIds, extra] as const);
  await page.goto('/character/seeded');
  await page.getByRole('button', { name: /^Edit/ }).first().click();
  await page.waitForURL(/\/builder/);
  await page.evaluate((path) => {
    window.history.pushState({}, '', path);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, `/builder/${step}`);
  await expect(page.getByRole('heading', { name: /^Choose (Spells|Equipment)$/ })).toBeVisible();
};

test('a Sorcerer can drop spells kept from being a Bard', async ({ page }) => {
  await openBuilderAs(page, 'basic-rules-2024-sorcerer', [
    'basic-rules-2024-longstrider', 'basic-rules-2024-identify', 'basic-rules-2024-shield'
  ]);
  await expect(page.getByText('Not on your spell lists')).toHaveCount(2);
  expect(await pageScrollsSideways(page)).toBe(false);
  await page.getByRole('button', { name: 'Remove Longstrider' }).click();
  await expect(page.getByRole('button', { name: 'Remove Longstrider' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Remove Identify' }).click();
  await expect(page.getByText('Not on your spell lists')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Remove Shield' })).toBeVisible();
});

test('a Sorcerer can drop the kit kept from being a Bard', async ({ page }) => {
  await openBuilderAs(page, 'basic-rules-2024-sorcerer', [], 'equipment', [
    'basic-rules-2024-bard::0::leather-armor', 'basic-rules-2024-bard::0::entertainers-pack', 'basic-rules-2024-shield'
  ]);
  await expect(page.getByText('· Leftover')).toHaveCount(2);
  expect(await pageScrollsSideways(page)).toBe(false);
  await page.getByRole('button', { name: 'Remove 2 leftover items' }).click();
  await expect(page.getByText('· Leftover')).toHaveCount(0);
  await page.getByRole('button', { name: 'Remove Shield' }).click();
  await expect(page.getByRole('button', { name: 'Remove Shield' })).toHaveCount(0);
});

test('a language, skill and tool nothing grants any more can be removed', async ({ page }) => {
  await openBuilderAs(page, 'basic-rules-2024-sorcerer', [], 'spells', [], {
    backgroundId: 'basic-rules-2024-sage',
    backgroundLanguageSelections: ['Giant'],
    proficiencies: { skills: ['Acrobatics', 'Deception'], saves: [], tools: ['Lute'], languages: ['Orc'], armor: [], weapons: [] }
  });
  await expect(page.getByText('Leftover choices')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove Deception' })).toHaveCount(0);
  expect(await pageScrollsSideways(page)).toBe(false);
  await page.getByRole('button', { name: 'Remove Giant' }).click();
  await page.getByRole('button', { name: 'Remove all' }).click();
  await expect(page.getByText('Leftover choices')).toHaveCount(0);
});

test('a pasted spell is saved and offered in the builder', async ({ page }) => {
  await page.goto('/homebrew');
  await page.getByRole('tab', { name: 'Spells' }).click();
  await page.getByRole('button', { name: 'Paste a spell' }).click();
  await page.getByLabel('Spell text').fill(`Sonic Lance
2nd-level evocation
Casting Time: 1 action
Range: 60 feet
Components: V, M (a tuning fork, bent)
Duration: Instantaneous
Classes: Sorcerer
The target makes a CON save or takes 3d8 sonic damage.`);
  await page.getByRole('button', { name: 'Fill in the form' }).click();
  await expect(page.getByLabel('Name')).toHaveValue('Sonic Lance');
  await page.getByLabel('Dice', { exact: true }).fill('3d8');
  await page.getByLabel('Damage Types').fill('sonic');
  await page.getByLabel('Extra dice per slot level').fill('1d8');
  const preview = page.getByRole('region', { name: 'Preview' });
  await expect(preview.getByText('CON Save', { exact: true })).toBeVisible();
  await expect(preview.getByText('3d8 Sonic', { exact: true })).toBeVisible();
  await expect(preview.getByText('+1d8 per slot level above 2', { exact: true })).toBeVisible();
  expect(await pageScrollsSideways(page)).toBe(false);
  await page.getByRole('button', { name: 'Save Entry' }).click();
  await expect(page.getByText('homebrew-sonic-lance')).toBeVisible();

  await openBuilderAs(page, 'basic-rules-2024-sorcerer', []);
  await page.getByPlaceholder('Search spells...').fill('Sonic Lance');
  await page.getByRole('button', { name: 'Add Spell' }).click();
  await expect(page.getByRole('button', { name: 'Remove Sonic Lance' })).toBeVisible();
});
