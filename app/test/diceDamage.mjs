// Run with `npm run test:dice-damage`.
import assert from 'node:assert/strict';
import test from 'node:test';
import { canThrowOnSurface, normalizeDiceNotation, parseDiceNotation } from '@/lib/diceNotation';
import { deriveSheetActions } from '@/lib/sheetActions';
import { priceInCopper } from '@/lib/sheetInventory';
import { applyDamage } from '@/lib/sheetPlayState';

const attack = (overrides) => ({
  name: 'Longsword', kind: 'Melee Weapon Attack', attackBonus: 5, damage: '1d8+3 slashing',
  ability: 'strength', proficient: true, properties: [], ...overrides
});
const damagesOf = (overrides) => deriveSheetActions({
  attacks: [attack(overrides)], spells: [], features: [], classResources: [], characterLevel: 1
})[0].damages.map((entry) => entry.notation);

test('a weapon rolls its damage, each versatile grip on its own', () => {
  assert.deepEqual(damagesOf({ versatileDamage: '1d10+3 slashing' }), ['1d8+3', '1d10+3']);
  assert.deepEqual(damagesOf({ damage: '1d8 piercing' }), ['1d8']);
});

test('flat damage names no die, so it is not a throw', () => {
  assert.deepEqual(damagesOf({ damage: '4 bludgeoning' }), [undefined]);
});

test('a stat block with two sets of dice throws both', () => {
  assert.equal(normalizeDiceNotation('2d6+5 + 1d12'), '2d6+1d12+5');
});

test('a printed minus subtracts, whichever character the book used', () => {
  for (const minus of ['-', '−', '–']) assert.equal(parseDiceNotation(`1d4${minus}1`).modifier, -1);
});

test('a d3 is resolved without the 3D surface, which has no model for one', () => {
  assert.equal(canThrowOnSurface('1d3'), false);
  assert.equal(canThrowOnSurface('2d6+1d12+5'), true);
});

test('prices compare across coins', () => {
  assert.ok(priceInCopper({ amount: 5, unit: 'sp' }) < priceInCopper({ amount: 2, unit: 'gp' }));
});

const downed = (deathSaves) => ({ hp: { current: 0, maximum: 10, temporary: 0 }, deathSaves });

test('damage at 0 hit points is a failed death save', () => {
  assert.deepEqual(applyDamage(downed({ successes: 1, failures: 1 }), 3).deathSaves, { successes: 1, failures: 2 });
  assert.deepEqual(applyDamage(downed({ successes: 3, failures: 1 }), 3).deathSaves, { successes: 0, failures: 1 });
  assert.equal(applyDamage(downed({ successes: 0, failures: 3 }), 3).deathSaves, undefined);
});
