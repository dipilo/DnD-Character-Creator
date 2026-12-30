// Real homebrew statblock shapes through the paste reader and the form. Run with `npm run test:homebrew-spells`.
import assert from 'node:assert/strict';
import { test } from 'node:test';

const { createEmptySpellDraft, createSpellDraft, spellDraftToEntry } = await import('@/lib/homebrewSpell');
const { parsePastedSpell } = await import('@/lib/spellPaste');
const { describeUnavailablePick } = await import('@/lib/spellAccess');
const { dedupeByNamePreferringEdition } = await import('@/lib/contentSelection');

const paste = (text) => spellDraftToEntry({ ...createEmptySpellDraft(), ...parsePastedSpell(text) });

test('a D&D Beyond page copy, values under their labels and footnoted', () => {
  const spell = paste(`Thunder Charge
LEVEL
2nd
CASTING TIME
1 Action
RANGE/AREA
Self
COMPONENTS
S, M *
DURATION
Special 1 Minute
SCHOOL
Evocation
ATTACK/SAVE
None
DAMAGE/EFFECT
Buff
Your next strike deals an extra 3d12 lightning damage.

If unused, you take 1d12 lightning damage.
* - (A knucklebone, and a branch from a tree struck by lightning)
Spell Tags: Damage
Available For: Sorcerer (Legacy), Wizard (Legacy)`);
  assert.equal(spell.level, 2);
  assert.equal(spell.duration, 'Special 1 Minute');
  assert.deepEqual(spell.components, ['S', 'M (A knucklebone, and a branch from a tree struck by lightning)']);
  assert.deepEqual(spell.classes, ['Sorcerer', 'Wizard']);
  assert.equal(spell.description, 'Your next strike deals an extra 3d12 lightning damage.\n\nIf unused, you take 1d12 lightning damage.');
});

test('homebrew document markdown, a reaction and an upcast', () => {
  const spell = paste(`#### Spellsteal
*3rd-level abjuration*
___
- **Casting Time:** 1 reaction, which you take when a creature casts a spell
- **Range:** 60 feet
- **Components:** V, S
- **Duration:** Concentration, up to 1 minute

You steal the spell.

- One bullet
- Another

***At Higher Levels.*** The level increases by 1 for every level of spell slot above 4th.`);
  assert.equal(spell.name, 'Spellsteal');
  assert.equal(spell.school, 'Abjuration');
  assert.match(spell.castingTime, /which you take when/);
  assert.equal(spell.concentration, true);
  assert.match(spell.description, /- One bullet\n- Another$/);
  assert.match(spell.higherLevels, /^The level increases/);
});

test('a one-line caption, and the 2024 level line', () => {
  const spell = paste(`Time Skip
Level 1 Chronomancy (Wizard, Arcane Archer)
Casting Time: 1 action or Ritual Range: Touch Components: V, S, M (a watch) Duration: Instantaneous
Gone. At Higher Levels: One more target.`);
  assert.equal(spell.level, 1);
  assert.equal(spell.school, 'Chronomancy');
  assert.deepEqual(spell.classes, ['Wizard', 'Arcane Archer']);
  assert.equal(spell.ritual, true);
  assert.equal(spell.castingTime, '1 action');
  assert.equal(spell.range, 'Touch');
  assert.equal(spell.higherLevels, 'One more target.');
});

test('a cantrip with no components and a roll table keeps its rows', () => {
  const spell = paste(`Card Throw
Evocation cantrip
Casting Time: 1 action
Range: 60 feet
Components: None
Duration: Instantaneous
Make a ranged spell attack.
d6 | Color | Type
1 | Red | Fire`);
  assert.equal(spell.level, 0);
  assert.deepEqual(spell.components, []);
  assert.match(spell.description, /d6 \| Color \| Type\n1 \| Red \| Fire$/);
});

test('every field survives saving and reopening', () => {
  const draft = {
    ...createEmptySpellDraft(), name: '火球', level: '2', school: 'Evocation', range: 'Self', description: 'Boom.',
    verbal: true, material: true, materialText: 'salt, ash', otherComponents: 'one Hit Die', classes: 'Wizard',
    attack: 'ranged', saves: ['wisdom'], dice: '2d6 + 3', damageTypes: 'sonic', healing: true, upcastDice: '1d6'
  };
  const saved = spellDraftToEntry(draft);
  assert.equal(saved.id, 'homebrew-火球');
  assert.deepEqual(saved.components, ['V', 'M (salt, ash)', 'one Hit Die']);
  assert.deepEqual(spellDraftToEntry(createSpellDraft(saved)), saved);
});

test('a copied book spell gets its split material back', () => {
  const draft = createSpellDraft({
    id: 'a', name: 'Animate Dead', level: 3, school: 'Necromancy', castingTime: '1 minute', range: '10 feet',
    components: ['V', 'S', 'M (a drop of blood', 'a piece of flesh', 'and a pinch of bone dust)'],
    duration: 'Instantaneous', description: 'Rise.', ritual: false, concentration: false, classes: ['Wizard'], source: 'Book'
  });
  assert.equal(draft.materialText, 'a drop of blood, a piece of flesh, and a pinch of bone dust');
  assert.equal(draft.otherComponents, '');
});

test('a bad draft says what is wrong', () => {
  const ready = { ...createEmptySpellDraft(), name: 'X', school: 'Y', range: 'Self', description: 'Z' };
  assert.throws(() => spellDraftToEntry(createEmptySpellDraft()), /Name, School, Range, Description/);
  assert.throws(() => spellDraftToEntry({ ...ready, dice: 'lots' }), /isn't dice/);
  assert.throws(() => spellDraftToEntry({ ...ready, tierDice: '2d6' }), /starting dice/);
});

test('a Bard pick is flagged for a Sorcerer, and a subclass name opens a list', () => {
  const access = { listNames: new Set(['sorcerer', 'arcane archer']), expandedSpells: new Map([['aid', 'sorcerer']]), maxSpellLevel: 1 };
  const spell = (name, classes, level = 1) => ({ name, classes, level });
  assert.equal(describeUnavailablePick(spell('Longstrider', ['Bard']), access), 'Not on your spell lists');
  assert.equal(describeUnavailablePick(spell('Fire Arrow', ['Arcane Archer']), access), undefined);
  assert.equal(describeUnavailablePick(spell('Aid', ['Cleric']), access), undefined);
  assert.equal(describeUnavailablePick(spell('Fly', ['Sorcerer'], 3), access), 'Level too high');
  assert.equal(describeUnavailablePick(spell('Fly', ['Sorcerer']), { ...access, listNames: new Set() }), 'No spellcasting class');
  assert.equal(describeUnavailablePick(undefined, access), 'Not in your library');
});

test("a homebrew rework is listed beside the book's spell", () => {
  const book = { id: 'a', name: 'Witch Bolt', source: "Player's Handbook (2024)", sourceId: 'phb-2024' };
  const rework = { id: 'b', name: 'Witch Bolt', source: 'Homebrew', sourceId: 'homebrew' };
  assert.deepEqual(dedupeByNamePreferringEdition([book, rework], '2024').map((entry) => entry.id), ['a', 'b']);
});
