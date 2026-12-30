import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { pageScrollsSideways } from './fixtures';

const seat = (id: number, name: string, claimed: boolean) => ({
  id, campaign_id: 42, name, discord: null, timezone: null, is_claimed: claimed, ddb_json: null
});
const character = (id: string, name: string, playerId: number | null, userId = 7) => ({
  id, name, summary: 'Level 1 Cleric', user_id: userId, campaign_id: 42, player_id: playerId, visibility: 'campaign',
  schema_version: 1, version: 1, created_at: null, updated_at: null,
  owner_name: 'ada', player_name: null, can_read: true, can_edit: userId === 7
});

async function stubTable(page: Page, role: 'owner' | 'member') {
  const seated: unknown[] = [];
  const party = [character('sheet-1', 'Keth', null), character('sheet-2', 'Moss', null, 9)];
  await page.route('**/api/**', (route) => route.fulfill({ json: {} }));
  await page.route('**/api/me', (route) => route.fulfill({ json: { user: { id: 7, username: 'ada', discord_id: null, created_at: null } } }));
  await page.route('**/api/campaigns', (route) => route.fulfill({ json: { campaigns: [{
    id: 42, name: 'Strahd', owner_user_id: role === 'owner' ? 7 : 9, created_at: null, campaign_code: null, sort_index: 0,
    allowed_source_ids: null, system_id: 'dnd-5e'
  }] } }));
  await page.route('**/api/campaigns/42/members', (route) => route.fulfill({ json: { members: [
    { campaign_id: 42, user_id: 7, username: 'ada', role, permissions: null, player_id: 1 }
  ] } }));
  await page.route(/\/api\/players(\?|$)/, (route) => route.fulfill({
    json: [seat(1, 'Ada', true), seat(2, 'Bo', false)]
  }));
  await page.route(/\/api\/groups/, (route) => route.fulfill({ json: [] }));
  await page.route('**/api/campaigns/42/characters', (route) => route.fulfill({ json: { characters: party } }));
  await page.route(/\/api\/characters(\?|$)/, (route) => route.fulfill({ json: { characters: [party[0]] } }));
  await page.route('**/api/characters/sheet-1/seat', (route) => {
    seated.push(route.request().postDataJSON());
    return route.fulfill({ json: { ok: true, character: party[0] } });
  });
  return seated;
}

test('a character already in the party can change seat', async ({ page }) => {
  const seated = await stubTable(page, 'owner');
  await page.goto('/campaign/42/party');
  // Only the reader's own character offers it: the server refuses anyone else's.
  await expect(page.getByRole('button', { name: 'Change seat' })).toHaveCount(1);
  await page.getByRole('button', { name: 'Change seat' }).click();
  await page.getByRole('combobox', { name: 'Seat' }).click();
  await page.getByRole('option', { name: 'Bo' }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => seated).toEqual([{ campaign_id: 42, player_id: 2 }]);
  expect(await pageScrollsSideways(page)).toBe(false);
});

test('an empty seat takes a character, and a player only sees it on their own', async ({ page }) => {
  const seated = await stubTable(page, 'member');
  await page.goto('/campaign/42/roster');
  await expect(page.getByText('No character in this seat yet.')).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Attach a character' })).toHaveCount(1);
  await page.getByRole('button', { name: 'Attach a character' }).click();
  await page.getByRole('combobox', { name: 'Character' }).click();
  await page.getByRole('option', { name: /Keth/ }).click();
  await page.getByRole('button', { name: 'Attach', exact: true }).click();
  await expect.poll(() => seated).toEqual([{ campaign_id: 42, player_id: 1 }]);
});

interface Seed { classId: string; subclassId?: string; level?: number; backgroundId?: string; equipment?: string[] }

const seed = (page: Page, { classId, subclassId, level = 3, backgroundId = '', equipment = [] }: Seed) =>
  page.addInitScript((held) => {
    if (window.localStorage.getItem('dnd-character-storage')) return;
    window.localStorage.setItem('dnd-character-storage', JSON.stringify({
      state: { characters: [held], syncMeta: { [held.id]: { version: null, dirty: true } }, pendingDeletes: [], pendingSeats: {}, uploadPromptDismissedAt: null },
      version: 0
    }));
  }, {
    id: 'seeded', name: 'Seeded', speciesId: 'basic-rules-2024-elf', backgroundId,
    classes: [{ classId, subclassId, level, hitDiceUsed: 0 }],
    abilityScores: { strength: 10, dexterity: 12, constitution: 12, intelligence: 10, wisdom: 16, charisma: 10 },
    hp: { current: 20, maximum: 20, temporary: 0 },
    features: [], feats: [], spells: [], currency: {},
    equipment: equipment.map((equipmentId) => ({ equipmentId, quantity: 1, equipped: false })),
    proficiencies: { skills: [], saves: [], tools: [], languages: [], armor: [], weapons: [] },
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z'
  });

test('starting gold is in the purse, not carried, and stays spent', async ({ page }) => {
  await seed(page, {
    classId: 'basic-rules-2024-cleric', backgroundId: 'hermit',
    equipment: ['background::hermit::4::5-gp', 'basic-rules-2024-cleric::0::option-b-110-gp::110-gp']
  });
  await page.goto('/character/seeded');
  await page.getByRole('tab', { name: 'Equipment' }).click();
  const gold = page.getByLabel('Gold');
  await expect(gold).toHaveValue('115');
  await expect(page.getByText('No extra carried equipment.')).toBeVisible();

  await gold.fill('0');
  // The store writes on a delay, and the reload has to read what it wrote.
  await expect.poll(() => page.evaluate(() => window.localStorage.getItem('dnd-character-storage'))).toContain('startingCoins');
  await page.reload();
  await page.getByRole('tab', { name: 'Equipment' }).click();
  await expect(page.getByLabel('Gold')).toHaveValue('0');
});

for (const [name, classId, subclassId, spell] of [
  ['2024 free rules', 'basic-rules-2024-cleric', 'basic-rules-2024-cleric-life-domain', 'Aid'],
  ['2014 built-in', 'cleric', 'light', 'Flaming Sphere'],
]) {
  test(`a ${name} domain hands out its spells`, async ({ page }) => {
    await seed(page, { classId, subclassId });
    await page.goto('/character/seeded');
    await page.getByRole('tab', { name: 'Spells' }).click();
    await expect(page.getByText(spell, { exact: true }).first()).toBeVisible();
    await expect(page.getByText(/^0\/\d+ prepared$/)).toBeVisible();
  });
}

const openStep = async (page: Page, step: RegExp) => {
  await page.goto('/character/seeded');
  await page.getByRole('button', { name: /edit/i }).first().click();
  await page.waitForURL(/builder/);
  await page.getByRole('link', { name: step }).or(page.getByRole('button', { name: step })).first().click();
};

test('a 2024 kit keeps its first item', async ({ page }) => {
  await seed(page, { classId: 'phb-2024-cleric' });
  await openStep(page, /Equipment/);
  await page.getByRole('button', { name: 'Chain Shirt', exact: true }).click();
  // Once as the option and once in the list of what it gives.
  await expect(page.getByText('Chain Shirt', { exact: true })).not.toHaveCount(1);
  await expect(page.getByText("Priest's Pack", { exact: true }).first()).toBeVisible();
});

test('an Abjurer writes a spell in the spellbook, then prepares it', async ({ page }) => {
  await seed(page, { classId: 'basic-rules-2024-wizard', subclassId: 'phb-2024-wizard-abjurer' });
  await page.goto('/character/seeded');
  await page.getByRole('tab', { name: 'Spells' }).click();
  await expect(page.getByText(/2 Wizard Abjuration spells up to level 2, for your spellbook/)).toBeVisible();
  await page.getByRole('button', { name: 'Choose 2 spells' }).click();
  await page.getByRole('button', { name: /^Shield / }).first().click();
  await expect(page.getByText(/^0\/\d+ prepared$/)).toBeVisible();
  await page.getByRole('button', { name: 'Prepare', exact: true }).click();
  await expect(page.getByText(/^1\/\d+ prepared$/)).toBeVisible();
  expect(await pageScrollsSideways(page)).toBe(false);
});

test('a Divine Soul picks from the Cleric list and chooses an affinity', async ({ page }) => {
  await seed(page, { classId: 'sorcerer', subclassId: 'divine-soul' });
  await openStep(page, /Spells/);
  await page.getByRole('combobox', { name: 'Divine Soul spells' }).click();
  await page.getByRole('option', { name: 'Law' }).click();
  await expect(page.getByText('Bless', { exact: true }).first()).toBeVisible();
  await page.getByPlaceholder(/search spells/i).fill('Healing Word');
  await expect(page.getByRole('button', { name: 'Add Spell' }).first()).toBeVisible();
});

test('a level 10 Fathomless knows the tentacles', async ({ page }) => {
  await seed(page, { classId: 'warlock', subclassId: 'tashas-warlock-the-fathomless', level: 10 });
  await page.goto('/character/seeded');
  await page.getByRole('tab', { name: 'Spells' }).click();
  await expect(page.getByText(/^(Evard.s )?Black Tentacles$/i).first()).toBeVisible();
});

test('alignment is set in the builder and changed on the sheet', async ({ page }) => {
  await seed(page, { classId: 'cleric', backgroundId: 'hermit' });
  await openStep(page, /Review/);
  await page.getByRole('combobox', { name: 'Alignment' }).click();
  await page.getByRole('option', { name: 'Chaotic Good' }).click();
  const exported = page.waitForEvent('download');
  await page.getByRole('button', { name: /PDF/ }).first().click();
  const pdf = await PDFDocument.load(await readFile(await (await exported).path()));
  expect(pdf.getForm().getTextField('Alignment').getText()).toBe('Chaotic Good');
  await page.getByRole('button', { name: /^Save/ }).first().click();
  await page.waitForURL(/character\//);
  await page.getByRole('tab', { name: 'Description' }).click();
  const alignment = page.getByRole('combobox', { name: 'Alignment' });
  await expect(alignment).toHaveText('Chaotic Good');
  await alignment.click();
  await page.getByRole('option', { name: 'Neutral', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.localStorage.getItem('dnd-character-storage'))).toContain('"alignment":"Neutral"');
  expect(await pageScrollsSideways(page)).toBe(false);
});

test('a Fiend warlock can pick from the expanded list', async ({ page }) => {
  await seed(page, { classId: 'warlock', subclassId: 'basic-rules-2014-warlock-the-fiend' });
  await openStep(page, /Spells/);
  await page.getByPlaceholder(/search spells/i).fill('Burning Hands');
  await expect(page.getByRole('button', { name: 'Add Spell' })).toHaveCount(1);
});

test('Circle of the Land asks for a land before it grants a list', async ({ page }) => {
  await seed(page, { classId: 'basic-rules-2024-druid', subclassId: 'basic-rules-2024-druid-circle-of-the-land' });
  await page.goto('/character/seeded');
  await page.getByRole('tab', { name: 'Spells' }).click();
  await expect(page.getByText('Fog Cloud', { exact: true })).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Circle of the Land spells' }).click();
  await page.getByRole('option', { name: 'Polar Land' }).click();
  await expect(page.getByText('Fog Cloud', { exact: true }).first()).toBeVisible();
  expect(await pageScrollsSideways(page)).toBe(false);
});
