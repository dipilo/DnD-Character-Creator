// What outlives a class, species or background change. Run with `npm run test:leftover-choices`.
import assert from 'node:assert/strict';
import { test } from 'node:test';

const { changeBackground, findLeftoverChoices, removeLeftoverChoices } = await import('@/lib/leftoverChoices');

const cls = (name, skillChoices) => ({
  entry: { classId: name, level: 1, hitDiceUsed: 0 },
  cls: { id: name, name, skillChoices, skillCount: 2, features: [], subclasses: [], equipmentOptions: [] }
});
const sorcerer = cls('Sorcerer', ['Arcana', 'Deception', 'Insight']);
const proficiencies = (picks) => ({ skills: [], tools: [], languages: [], armor: [], weapons: [], saves: [], ...picks });
const feats = [{ id: 'alert', name: 'Alert', features: [] }, { id: 'lucky', name: 'Lucky', features: [] }];
const criminal = { id: 'criminal', name: 'Criminal', languageCount: 0, grantedFeatNames: ['Alert'], feature: { name: 'x' } };
const acolyte = { id: 'acolyte', name: 'Acolyte', languageCount: 2, feature: { name: 'x' } };
const find = (character, extra = {}) =>
  findLeftoverChoices({ character, resolvedClasses: [sorcerer], feats, ...extra }).map(({ kind, value }) => `${kind}:${value}`);

test('a Bard skill the Sorcerer cannot choose is left over, and its own picks are not', () => {
  assert.deepEqual(find({ proficiencies: proficiencies({ skills: ['Acrobatics', 'Arcana'] }) }), ['skills:Acrobatics']);
  assert.deepEqual(
    find({ proficiencies: proficiencies({ skills: ['Acrobatics'] }) }, { resolvedClasses: [cls('Any', ['Any three skills'])] }),
    []
  );
});

test('a proficiency nothing grants is left over', () => {
  assert.deepEqual(
    find({ proficiencies: proficiencies({ languages: ['Elvish'], tools: ['Lute'], saves: ['charisma'] }) }),
    ['languages:Elvish', 'tools:Lute', 'saves:charisma']
  );
});

test('picks past what the background and species offer are left over', () => {
  const character = { backgroundLanguageSelections: ['Dwarvish', 'Giant'], speciesLanguageSelections: ['Orc'], backgroundSkillSelections: ['History'] };
  assert.deepEqual(find(character, { background: acolyte, species: { languages: ['Common', 'One language of your choice'], features: [] } }),
    ['backgroundSkillSelections:History']);
  assert.deepEqual(find(character, { background: criminal, species: { languages: ['Common'], features: [] } }), [
    'backgroundLanguageSelections:Dwarvish', 'backgroundLanguageSelections:Giant',
    'backgroundSkillSelections:History', 'speciesLanguageSelections:Orc'
  ]);
});

test("feats past the limit are listed, and the background's own is not", () => {
  assert.deepEqual(find({ feats: ['alert', 'lucky'] }, { background: criminal }), ['feats:lucky']);
  assert.deepEqual(find({ feats: ['alert'] }, { background: criminal }), []);
});

test('removing takes only what was asked for', () => {
  const character = { proficiencies: proficiencies({ skills: ['Acrobatics', 'Arcana'], languages: ['Elvish'] }), feats: ['lucky'] };
  const context = { character, resolvedClasses: [sorcerer], feats };
  const patch = removeLeftoverChoices(character, findLeftoverChoices(context));
  assert.deepEqual(patch, { proficiencies: proficiencies({ skills: ['Arcana'] }), feats: [] });
});

test('changing background clears its picks and its free feat', () => {
  const character = { backgroundId: 'criminal', backgroundLanguageSelections: ['Giant'], feats: ['alert', 'lucky'] };
  assert.deepEqual(changeBackground(character, criminal, 'acolyte', feats), {
    backgroundId: 'acolyte', backgroundLanguageSelections: [], backgroundSkillSelections: [], feats: ['lucky']
  });
  assert.deepEqual(changeBackground(character, criminal, 'criminal', feats), {});
});
