import { useMemo } from 'react';
import { useContentLibrary } from '@/data/runtimeContent';
import { defaultLanguageOptions, skillNames } from '@/lib/builderRules';
import type { Proficiency } from '@/types/dnd';

// Built from the content library, so suggestions grow with it rather than being hardcoded.

// Case-insensitive dedupe that keeps the first-seen casing, so "Light Armor"
// and "light armor" from different sources collapse into one suggestion.
function collectDistinct(values: Iterable<string | undefined | null>): string[] {
  const canonicalByKey = new Map<string, string>();
  for (const value of values) {
    const trimmed = value?.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!canonicalByKey.has(key)) canonicalByKey.set(key, trimmed);
  }
  return [...canonicalByKey.values()].sort((a, b) => a.localeCompare(b));
}

// Drops anything reading like a sentence: source data leaks prose into short-noun fields.
const SENTENCE_FRAGMENT_LEAD = /^(choose|and|or|all|any|as|the|see|another|other)\b/i;
// Trailing "property"/"properties" means the source text was describing a
// rule ("weapons with the Light property"), not naming a pickable item.
const SENTENCE_FRAGMENT_TRAIL = /\bpropert(y|ies)$/i;
const MAX_ITEM_WORDS = 3;

function collectAtomicItems(values: Iterable<string | undefined | null>): string[] {
  const canonicalByKey = new Map<string, string>();
  for (const value of values) {
    const trimmed = value?.trim();
    if (!trimmed) continue;
    if (SENTENCE_FRAGMENT_LEAD.test(trimmed) || SENTENCE_FRAGMENT_TRAIL.test(trimmed)) continue;
    if (trimmed.includes('(') || trimmed.includes('"') || trimmed.includes('“')) continue;
    if (trimmed.split(/\s+/).length > MAX_ITEM_WORDS) continue;
    const key = trimmed.toLowerCase();
    if (!canonicalByKey.has(key)) canonicalByKey.set(key, trimmed);
  }
  return [...canonicalByKey.values()].sort((a, b) => a.localeCompare(b));
}

function collectFeatureNames(...featureLists: Array<Array<{ name: string }>>): string[] {
  return collectDistinct(featureLists.flatMap((features) => features.map((feature) => feature.name)));
}

export function useHomebrewSuggestions() {
  const library = useContentLibrary();

  return useMemo(() => {
    const { classes, subclasses, backgrounds, species, monsters, spells, equipment, feats } = library;

    const skills = [...skillNames] as string[];
    const toolProficiencies = collectAtomicItems([
      ...classes.flatMap((entry) => entry.toolProficiencies ?? []),
      ...backgrounds.flatMap((entry) => entry.toolProficiencies ?? []),
      ...equipment.filter((item) => item.type === 'tool').map((item) => item.name)
    ]);
    const armorProficiencies = collectAtomicItems(classes.flatMap((entry) => entry.armorProficiencies));
    const weaponProficiencies = collectAtomicItems(classes.flatMap((entry) => entry.weaponProficiencies));
    // A monster's Languages line is often prose, so it is not a suggestion source.
    const languages = collectAtomicItems([...defaultLanguageOptions, ...species.flatMap((entry) => entry.languages ?? [])]);

    const proficiencyNames = collectDistinct([...skills, ...toolProficiencies, ...armorProficiencies, ...weaponProficiencies, ...languages]);
    const proficiencyTypeByLowerName = new Map<string, Proficiency['type']>();
    for (const name of skills) proficiencyTypeByLowerName.set(name.toLowerCase(), 'skill');
    for (const name of toolProficiencies) proficiencyTypeByLowerName.set(name.toLowerCase(), 'tool');
    for (const name of armorProficiencies) proficiencyTypeByLowerName.set(name.toLowerCase(), 'armor');
    for (const name of weaponProficiencies) proficiencyTypeByLowerName.set(name.toLowerCase(), 'weapon');
    for (const name of languages) proficiencyTypeByLowerName.set(name.toLowerCase(), 'language');

    return {
      skills,
      languages,
      toolProficiencies,
      armorProficiencies,
      weaponProficiencies,
      proficiencyNames,
      resolveProficiencyType: (name: string): Proficiency['type'] => proficiencyTypeByLowerName.get(name.toLowerCase()) ?? 'skill',
      classNames: collectDistinct(classes.map((entry) => entry.name)),
      subclassNames: collectDistinct(subclasses.map((entry) => entry.name)),
      classIds: collectDistinct(classes.map((entry) => entry.id)),
      speciesNames: collectDistinct(species.map((entry) => entry.name)),
      equipmentNames: collectDistinct(equipment.map((entry) => entry.name)),
      spellSchools: collectDistinct(spells.map((entry) => entry.school)),
      castingTimes: collectDistinct(spells.map((entry) => entry.castingTime)),
      spellRanges: collectDistinct(spells.map((entry) => entry.range)),
      spellDurations: collectDistinct(spells.map((entry) => entry.duration)),
      monsterTypes: collectDistinct(monsters.map((entry) => entry.type)),
      alignments: collectDistinct(monsters.map((entry) => entry.alignment)),
      monsterSavingThrows: collectAtomicItems(monsters.flatMap((entry) => entry.savingThrows ?? [])),
      monsterSkills: collectAtomicItems(monsters.flatMap((entry) => entry.skills ?? [])),
      damageResistances: collectAtomicItems(monsters.flatMap((entry) => entry.damageResistances ?? [])),
      damageImmunities: collectAtomicItems(monsters.flatMap((entry) => entry.damageImmunities ?? [])),
      conditionImmunities: collectAtomicItems(monsters.flatMap((entry) => entry.conditionImmunities ?? [])),
      senses: collectAtomicItems(monsters.flatMap((entry) => entry.senses ?? [])),
      weaponProperties: collectAtomicItems(equipment.flatMap((entry) => entry.properties ?? [])),
      damageTypes: collectAtomicItems(equipment.map((entry) => entry.damageType)),
      featureNames: collectFeatureNames(
        classes.flatMap((entry) => entry.features),
        subclasses.flatMap((entry) => entry.features),
        species.flatMap((entry) => entry.features),
        feats.flatMap((entry) => entry.features)
      ),
      monsterTraitNames: collectFeatureNames(monsters.flatMap((entry) => entry.traits)),
      monsterActionNames: collectFeatureNames(
        monsters.flatMap((entry) => entry.actions),
        monsters.flatMap((entry) => entry.bonusActions ?? []),
        monsters.flatMap((entry) => entry.reactions ?? []),
        monsters.flatMap((entry) => entry.legendaryActions ?? [])
      )
    };
  }, [library]);
}
