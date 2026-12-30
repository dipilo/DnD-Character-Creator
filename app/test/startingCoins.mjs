// Starting money reaches the purse once and never the carried list. Run with `npm run test:starting-coins`.
import assert from 'node:assert/strict';
import { test } from 'node:test';

const { splitStartingCoins, settleStartingCoins, creditStartingCoins, withoutCoinLines } = await import('@/lib/startingCoins');
const { isLeftoverGrant } = await import('@/lib/startingEquipment');
const { resolveCharacterEquipment } = await import('@/lib/builderRules');

test('the printed shapes of a money line all read as coins', () => {
  assert.deepEqual(splitStartingCoins('5 gp'), { label: '', coins: { gp: 5 } });
  assert.deepEqual(splitStartingCoins('Option B (110 GP)'), { label: '', coins: { gp: 110 } });
  assert.deepEqual(splitStartingCoins('A belt pouch containing 15 gp'), { label: 'A belt pouch', coins: { gp: 15 } });
  assert.deepEqual(splitStartingCoins("Oil, Traveler's Clothes, 16 gp"), { label: "Oil, Traveler's Clothes", coins: { gp: 16 } });
});

test('a kit line is leftover once its class or background is gone', () => {
  const held = { classIds: ['sorcerer'], backgroundId: 'sage', resolveClassId: (id) => (id === 'old-sorcerer' ? 'sorcerer' : id) };
  assert.equal(isLeftoverGrant('bard::0::leather-armor', held), true);
  assert.equal(isLeftoverGrant('background::acolyte::0::robe', held), true);
  for (const id of ['old-sorcerer::0::dagger', 'sorcerer::0::dagger', 'background::sage::0::quill', 'phb-2024-lute']) {
    assert.equal(isLeftoverGrant(id, held), false, id);
  }
});

test('a price and a prop are not money', () => {
  assert.deepEqual(splitStartingCoins('jewelry worth 10 gp'), { label: 'jewelry worth 10 gp' });
  assert.equal(splitStartingCoins('foot-long chain made of ten gold coins').coins, undefined);
  assert.equal(splitStartingCoins('Arrows (20)').coins, undefined);
});

const pouch = { id: 'pouch', name: 'Pouch', type: 'gear', source: 'Book', cost: { amount: 1, unit: 'gp' }, weight: 1 };
const resolve = (ids) => resolveCharacterEquipment({
  equipment: ids.map((equipmentId) => ({ equipmentId, quantity: 1, equipped: false })),
  getEquipmentById: () => undefined,
  findEquipmentByName: (name) => (name.toLowerCase() === 'pouch' ? pouch : undefined),
  getClassById: () => ({
    name: 'Cleric',
    equipmentOptions: [[
      { name: 'Chain Shirt', type: 'armor', contents: [{ name: 'Mace', type: 'weapon' }, { name: '7 gp', type: 'gold' }] },
      { name: '110 gp', type: 'gold' }
    ]]
  }),
  getBackgroundById: () => ({
    name: 'Hermit',
    equipment: [{ name: '5 gp', type: 'gold' }, { name: 'Pouch containing 10 gp', type: 'gear' }]
  })
});

test('money leaves the carried list, and the pouch it came in stays', () => {
  const resolved = resolve(['background::hermit::0::5-gp', 'cleric::0::110-gp', 'background::hermit::1::pouch']);
  assert.deepEqual(withoutCoinLines(resolved).map((entry) => [entry.name, entry.item?.id]), [['Pouch', 'pouch']]);
  assert.deepEqual(settleStartingCoins({}, resolved), { currency: { gp: 125 }, startingCoins: { gp: 125 } });
});

test('a kit saved with the old 70 gp slug still reads as the coins', () => {
  const [entry] = resolve(['cleric::0::chain-shirt::70-gp']);
  assert.deepEqual([entry.coins, entry.coinsOnly], [{ gp: 7 }, true]);
});

test('settling twice pays once, and swapping the kit pays the difference', () => {
  const first = settleStartingCoins({}, resolve(['cleric::0::110-gp']));
  assert.deepEqual(settleStartingCoins(first, resolve(['cleric::0::110-gp'])), first);
  const spent = { ...first, currency: { gp: 30 } };
  assert.deepEqual(settleStartingCoins(spent, resolve(['cleric::0::110-gp'])).currency, { gp: 30 });
  assert.deepEqual(settleStartingCoins(first, resolve(['cleric::0::chain-shirt::7-gp'])).currency, { gp: 7 });
});

test('an older character is credited once, and a purse typed in by hand is left alone', () => {
  const resolved = resolve(['background::hermit::0::5-gp']);
  assert.deepEqual(creditStartingCoins({}, resolved).currency, { gp: 5 });
  assert.deepEqual(creditStartingCoins({ currency: { sp: 3 } }, resolved).currency, { sp: 3, gp: 5 });
  assert.deepEqual(creditStartingCoins({ currency: { gp: 5 } }, resolved).currency, { gp: 5 });
  const spent = { startingCoins: { gp: 5 } };
  assert.equal(creditStartingCoins(spent, resolved), spent);
});
