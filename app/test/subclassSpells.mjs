// Which spells a subclass hands out, and from what. Run with `npm run test:subclass-spells`.
import assert from 'node:assert/strict';
import { test } from 'node:test';

const {
  readSubclassSpellGrants, fillSubclassSpellGrants, getActiveSubclassSpells, getPendingSubclassSpellLists,
  getActiveSubclassSpellChoices, getActiveExpandedClasses, getActiveExpandedSpells, describeSubclassSpellChoice
} =
  await import('@/lib/subclassSpells');
const { countedSpellPicks, isGrantedSpell, resolveSubclassSpellEntries } = await import('@/lib/featGrants');

const subclass = (description, overrides = {}) => ({
  id: 'sub', name: 'Sub', description: '',
  features: [{ id: 'f', name: 'Domain Spells', description, level: 1, source: 'Book' }],
  ...overrides
});

test('a printed table is read, and "and" inside a spell name is not a separator', () => {
  assert.deepEqual(readSubclassSpellGrants(subclass('1st: alarm, protection from evil and good\n3rd | Aid (a PHB spell)')), [
    { name: 'alarm', level: 1 }, { name: 'protection from evil and good', level: 1 }, { name: 'Aid', level: 3 }
  ]);
});

test('named cantrips are granted; an expanded list and a number column are not', () => {
  const cantrips = readSubclassSpellGrants(subclass('At 1st level, you learn the light and sacred flame cantrips.'));
  assert.deepEqual(cantrips.map((grant) => grant.name), ['light', 'sacred flame']);
  assert.deepEqual(readSubclassSpellGrants(subclass('An expanded list of spells.\n1st: bane, false life')), []);
  assert.deepEqual(readSubclassSpellGrants(subclass('The spell level.\n5th | 1/2 or lower')), []);
});

const land = subclass('Choose that land — arctic, or coast — and consult the spells.\n3rd: blur, web\n5th: slow\n3rd: silence\n5th: haste');

test('a table that starts over is a choice between lists', () => {
  const resolved = { entry: { level: 4 }, cls: { subclassLevel: 2 }, subclass: { ...land, grantedSpells: readSubclassSpellGrants(land) } };
  const [{ options }] = getPendingSubclassSpellLists([resolved]);
  assert.equal(options.length, 2);
  assert.deepEqual(getActiveSubclassSpells(resolved, undefined), []);
  assert.deepEqual(getActiveSubclassSpells(resolved, { sub: options[1] }).map((entry) => entry.name), ['silence']);
});

test('a parked subclass grants nothing', () => {
  const granting = { ...land, grantedSpells: [{ name: 'Mage Hand', level: 1 }] };
  assert.deepEqual(getActiveSubclassSpells({ entry: { level: 2 }, cls: { subclassLevel: 3 }, subclass: granting }, {}), []);
});

test('a printing without its table borrows the one with it, and an empty statement is an answer', () => {
  const [bare, full] = fillSubclassSpellGrants(
    [subclass('See the table.'), subclass('', { grantedSpells: [{ name: 'Aid', level: 3 }] })], () => 'same');
  assert.deepEqual(bare.grantedSpells, full.grantedSpells);
  const [none] = fillSubclassSpellGrants(
    [subclass('1st: bane, aid', { grantedSpells: [] }), full], () => 'same');
  assert.deepEqual(none.grantedSpells, []);
});

test('an expanded list widens the pool, by patron kind where the table has a column each', () => {
  const [genie] = fillSubclassSpellGrants([subclass(
    'The spells are added to the warlock spell list for you.\nSpell Level | Genie Spells | Dao Spells | Marid Spells\n1st | bane | sanctuary | fog cloud\n9th | wish | \u2014 | \u2014'
  )], () => 'same');
  const resolved = { entry: { level: 1 }, cls: { subclassLevel: 1 }, subclass: genie };
  assert.deepEqual(getPendingSubclassSpellLists([resolved])[0].options, ['Dao', 'Marid']);
  assert.deepEqual(getActiveExpandedSpells(resolved, { sub: 'Marid' }), ['bane', 'fog cloud', 'wish']);
  assert.equal(genie.grantedSpells, undefined);
  const [celestial] = fillSubclassSpellGrants([subclass('These are added to the warlock spell list for you. 1st: cure wounds, guiding bolt\n2nd: aid')], () => 'same');
  assert.deepEqual(celestial.expandedSpells.map((entry) => entry.name), ['cure wounds', 'guiding bolt', 'aid']);
});

test('a spell named on its own is granted, and an affinity line is a choice', () => {
  const at = (text) => readSubclassSpellGrants(subclass(text)).map(({ name, option }) => [name, option]);
  assert.deepEqual(at('You learn the spell Evard\u2019s black tentacles. It counts as a warlock spell.'), [['Evard\u2019s black tentacles', undefined]]);
  assert.deepEqual(at('At 3rd level, you learn the darkness spell, which doesn\u2019t count.'), [['darkness', undefined]]);
  assert.deepEqual(
    at('You learn an additional spell based on that affinity.\nGood: cure wounds\nNeutrality: protection from evil and good'),
    [['cure wounds', 'Good'], ['protection from evil and good', 'Neutrality']]);
});

test('a subclass can open another class list', () => {
  const soul = { ...subclass('Your link allows you to learn spells from the cleric class.'), id: 'soul' };
  assert.deepEqual(getActiveExpandedClasses({ entry: { level: 1 }, cls: { subclassLevel: 1 }, subclass: soul }), ['Cleric']);
  assert.deepEqual(getActiveExpandedClasses({ entry: { level: 1 }, cls: { subclassLevel: 3 }, subclass: soul }), []);
});

test('a pick arrives at its level, and a spellbook pick is not prepared', () => {
  const pick = { id: 'pick', level: 3, count: 1, spellLevels: [1, 2], classes: ['Wizard'], schools: ['Abjuration'] };
  const at = (level, choice) => ({ entry: { level }, cls: { subclassLevel: 3, sourceId: 'basic-rules-2024' }, subclass: { ...land, spellChoices: [choice] } });
  assert.deepEqual(getActiveSubclassSpellChoices(at(2, pick), {}), []);
  const spells = [{ id: 'shield', name: 'Shield', level: 1 }];
  const held = { subclassSpellSelections: { pick: ['shield'], stale: ['gone'] } };
  assert.equal(isGrantedSpell(resolveSubclassSpellEntries([at(3, pick)], held, spells), 'Shield'), true);
  const written = resolveSubclassSpellEntries([at(3, { ...pick, spellbook: true })], held, spells);
  assert.deepEqual(written.map((entry) => entry.name), ['Shield']);
  assert.equal(isGrantedSpell(written, 'Shield'), false);
});

test('a pick is described from its own fields', () => {
  assert.equal(describeSubclassSpellChoice({ count: 1, spellLevels: [0], classes: ['Druid'] }), '1 Druid cantrip');
  assert.equal(describeSubclassSpellChoice({ count: 1, spellLevels: [6], classes: ['Wizard'] }), '1 Wizard level 6 spell');
  assert.equal(describeSubclassSpellChoice({ count: 2, spellLevels: [0, 1, 2, 3], classes: ['Cleric', 'Druid', 'Wizard'] }), '2 Cleric, Druid, or Wizard cantrips or spells up to level 3');
  assert.equal(describeSubclassSpellChoice({ count: 2, spellLevels: [1, 2], classes: ['Wizard'], schools: ['Abjuration'], spellbook: true }), '2 Wizard Abjuration spells up to level 2, for your spellbook');
});

test('a grant resolves in the class printing and frees the pick it duplicates', () => {
  const spells = ['2014', '2024'].map((year) => ({
    id: `mage-hand-${year}`, name: 'Mage Hand', level: 0, source: `Basic Rules (${year})`, sourceId: `basic-rules-${year}`
  }));
  const granted = resolveSubclassSpellEntries([{
    entry: { level: 3 },
    cls: { subclassLevel: 3, source: 'Basic Rules (2024)', sourceId: 'basic-rules-2024' },
    subclass: { ...land, grantedSpells: [{ name: 'Mage Hand', level: 3 }] }
  }], {}, spells);
  assert.deepEqual(granted.map((entry) => entry.id), ['mage-hand-2024']);
  assert.deepEqual(countedSpellPicks([{ spellId: 'mage-hand-2014', prepared: true }], granted, (id) => spells.find((spell) => spell.id === id)), []);
});
