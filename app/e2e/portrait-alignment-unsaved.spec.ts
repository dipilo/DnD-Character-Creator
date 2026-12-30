import { expect, test, type Locator, type Page } from '@playwright/test';
import { pageScrollsSideways } from './fixtures';

const STORAGE_KEY = 'dnd-character-storage';

async function seed(page: Page, state: Record<string, unknown> = {}) {
  await page.addInitScript(({ key, state: extra }) => {
    if (window.localStorage.getItem(key)) return;
    window.localStorage.setItem(key, JSON.stringify({
      state: {
        characters: ['one', 'two'].map((id) => ({
          id, name: `Keth ${id}`, speciesId: 'human', backgroundId: 'hermit',
          classes: [{ classId: 'cleric', level: 1, hitDiceUsed: 0 }],
          abilityScores: { strength: 10, dexterity: 10, constitution: 10, intelligence: 10, wisdom: 14, charisma: 10 },
          abilityScoreBonuses: {}, hp: { current: 8, maximum: 8, temporary: 0 },
          features: [], feats: [], spells: [], equipment: [], currency: {},
          proficiencies: { skills: [], saves: [], tools: [], languages: [], armor: [], weapons: [] },
          createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z'
        })),
        syncMeta: { one: { version: null, dirty: true }, two: { version: null, dirty: true } },
        pendingDeletes: [], pendingSeats: {}, uploadPromptDismissedAt: null, ...extra
      },
      version: 0
    }));
  }, { key: STORAGE_KEY, state });
}

const storedName = (page: Page, id: string) => page.evaluate(({ key, id: wanted }) => {
  const { state } = JSON.parse(window.localStorage.getItem(key) ?? '{}');
  return state.characters.find((entry: { id: string }) => entry.id === wanted)?.name;
}, { key: STORAGE_KEY, id });

const prompt = (page: Page) => page.getByRole('alertdialog');

async function editName(page: Page, name: string) {
  await page.goto('/character/one');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.waitForURL(/builder\/review/);
  await page.getByLabel('Name *').fill(name);
}

/** The logo opens the builder, so leaving goes through the nav, which is a menu on a phone. */
async function leaveBuilder(page: Page) {
  const menu = page.getByRole('button', { name: 'Open menu' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('link', { name: 'Dice', exact: true }).click();
}

/** A 1000x3000 picture in the format asked for, made by the browser itself. */
async function tallPicture(page: Page, type: string) {
  const dataUrl = await page.evaluate((mime) => {
    const canvas = document.createElement('canvas');
    canvas.width = 1000;
    canvas.height = 3000;
    const context = canvas.getContext('2d')!;
    context.fillStyle = 'teal';
    context.fillRect(0, 0, 1000, 3000);
    return canvas.toDataURL(mime);
  }, type);
  return { name: 'portrait', mimeType: type, buffer: Buffer.from(dataUrl.split(',')[1], 'base64') };
}

const shownRatio = (image: Locator) => image.evaluate((node: HTMLImageElement) => {
  const box = node.getBoundingClientRect();
  return Math.round((box.height / box.width) * 10) / 10;
});

test('leaving an edited character asks, and each answer does what it says', async ({ page }) => {
  // Five full page loads in one test.
  test.slow();
  await seed(page);
  await editName(page, 'Moss');

  // Another step of the builder is not leaving.
  await page.getByRole('button', { name: /Equipment/ }).first().click();
  await page.waitForURL(/equipment/);
  await expect(prompt(page)).toHaveCount(0);

  await leaveBuilder(page);
  await expect(prompt(page)).toContainText('Save changes to Moss?');
  await prompt(page).getByRole('button', { name: 'Keep editing' }).click();
  await expect(prompt(page)).toHaveCount(0);
  expect(page.url()).toContain('/builder/equipment');

  await leaveBuilder(page);
  await prompt(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page).not.toHaveURL(/builder/);
  await expect.poll(() => storedName(page, 'one')).toBe('Moss');

  await editName(page, 'Fern');
  await leaveBuilder(page);
  await prompt(page).getByRole('button', { name: 'Close without saving' }).click();
  await expect(page).not.toHaveURL(/builder/);
  await page.goto('/characters');
  await expect(page.getByText('Moss').first()).toBeVisible();
  await expect(page.getByText('Fern')).toHaveCount(0);
});

test('the browser back button asks too', async ({ page }) => {
  await seed(page);
  await editName(page, 'Moss');
  await page.goBack();
  await expect(prompt(page)).toBeVisible();
  await prompt(page).getByRole('button', { name: 'Keep editing' }).click();
  await expect(page).toHaveURL(/builder\/review/);
  await expect(page.getByLabel('Name *')).toHaveValue('Moss');
});

test('an untouched character closes without a question', async ({ page }) => {
  await seed(page);
  await page.goto('/character/one');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.waitForURL(/builder\/review/);
  await leaveBuilder(page);
  await expect(page).not.toHaveURL(/builder/);
  await expect(prompt(page)).toHaveCount(0);
});

test('Save Changes on Review does not ask again', async ({ page }) => {
  await seed(page);
  await editName(page, 'Moss');
  await page.getByRole('button', { name: 'Save Changes' }).click();
  await page.waitForURL(/\/character\/one/);
  await expect(prompt(page)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Moss' })).toBeVisible();
});

test('opening another character does not silently drop an unfinished one', async ({ page }) => {
  await seed(page, {
    builderState: { currentStep: 'class', character: { name: 'Halfway', speciesId: 'human' }, selectedSourceIds: [] }
  });
  await page.goto('/character/two');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(prompt(page)).toContainText('Discard Halfway?');
  await prompt(page).getByRole('button', { name: 'Cancel' }).click();
  await page.goto('/characters');
  await expect(page.getByText('Halfway')).toBeVisible();
});

test('a half-written homebrew entry is not lost to a tab change', async ({ page }) => {
  await page.goto('/homebrew');
  const panel = page.getByRole('tabpanel');
  await panel.getByRole('textbox').first().fill('Lamplighter');
  await page.getByRole('tab', { name: 'Species' }).click();
  await expect(prompt(page)).toContainText('Save this homebrew entry?');
  await prompt(page).getByRole('button', { name: 'Keep editing' }).click();
  await expect(prompt(page)).toHaveCount(0);
  await expect(panel.getByRole('textbox').first()).toHaveValue('Lamplighter');
  await page.getByRole('tab', { name: 'Species' }).click();
  await prompt(page).getByRole('button', { name: 'Close without saving' }).click();
  await expect(page.getByRole('tab', { name: 'Species' })).toHaveAttribute('data-state', 'active');
});

test('a portrait keeps its shape and shows on the sheet and in the library', async ({ page }) => {
  await seed(page);
  await page.goto('/character/one');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.waitForURL(/builder\/review/);
  await page.locator('#portrait-image').setInputFiles(await tallPicture(page, 'image/webp'));
  const preview = page.getByAltText('Character portrait preview');
  await expect(preview).toBeVisible();
  expect(await shownRatio(preview)).toBe(3);
  // The PDF embeds only PNG and JPEG, so a WebP cannot be stored as it came.
  expect(await preview.getAttribute('src')).toMatch(/^data:image\/jpeg/);
  expect(await preview.evaluate((node: HTMLImageElement) => node.naturalHeight)).toBe(900);

  await page.getByRole('button', { name: 'Save Changes' }).click();
  await page.waitForURL(/\/character\/one/);
  await page.getByRole('button', { name: /View .* portrait/ }).click();
  const full = page.getByAltText('Portrait of Keth one');
  await expect(full).toBeVisible();
  expect(await shownRatio(full)).toBe(3);
  await expect(full).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Escape');
  expect(await pageScrollsSideways(page)).toBe(false);

  await page.goto('/characters');
  await expect(page.getByAltText('Portrait of Keth one')).toBeVisible();
  expect(await pageScrollsSideways(page)).toBe(false);

  await page.goto('/character/one');
  await page.getByRole('tab', { name: 'Description' }).click();
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(page.getByRole('button', { name: /View .* portrait/ })).toHaveCount(0);
});

test('the alignment grid moves by row and column, and clears', async ({ page }) => {
  await seed(page);
  await page.goto('/character/one');
  await page.getByRole('tab', { name: 'Description' }).click();
  const option = (name: string) => page.getByRole('radio', { name, exact: true });
  await expect(page.getByRole('radio')).toHaveCount(9);

  const boxes = await page.locator('label:has(input[type=radio])').evaluateAll((nodes) =>
    nodes.map((node) => node.getBoundingClientRect().toJSON()));
  expect(new Set(boxes.map((box) => Math.round(box.top))).size).toBe(3);
  expect(new Set(boxes.map((box) => Math.round(box.left))).size).toBe(3);
  expect(Math.min(...boxes.map((box) => box.height))).toBeGreaterThanOrEqual(44);

  await page.getByText('Lawful Good', { exact: true }).click();
  await expect(option('Lawful Good')).toBeChecked();
  await page.keyboard.press('ArrowDown');
  await expect(option('Lawful Neutral')).toBeChecked();
  await page.keyboard.press('ArrowRight');
  await expect(option('Neutral')).toBeChecked();
  await page.getByRole('button', { name: 'Clear Neutral' }).click();
  await expect(page.locator('input[type=radio]:checked')).toHaveCount(0);
  expect(await pageScrollsSideways(page)).toBe(false);
});
