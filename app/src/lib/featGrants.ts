// Nothing here names a feat: every restriction comes from the line the source printed.
import type {
  Character,
  CharacterSpell,
  Class,
  Feat,
  FeatOptionChoice,
  FeatSpellChoice,
  FeatureOption,
  Spell,
  Subclass
} from '@/types/dnd';
import { getRulesEdition, type RulesEdition } from '@/lib/builderRules';
import { dedupeByNamePreferringEdition } from '@/lib/contentSelection';
import { getActiveSubclassSpellChoices, getActiveSubclassSpells } from '@/lib/subclassSpells';

const normalize = (value: string) => value.toLowerCase().replaceAll(/[^a-z0-9]+/g, ' ').trim();

/** A feature name matches the feat's phrase whether the source pluralised it or not. */
const featureNameMatches = (featureName: string, wanted: string) => {
  const left = normalize(featureName);
  const right = normalize(wanted);
  return left === right || left === `${right}s` || `${left}s` === right;
};

/** By name, not id: a feat in one book grants a spell printed in another. */
export function findSpellByName(
  spells: readonly Spell[],
  name: string,
  preferredEdition: RulesEdition
): Spell | undefined {
  const wanted = normalize(name);
  const matches = spells.filter((spell) => normalize(spell.name) === wanted);
  if (matches.length <= 1) {
    return matches[0];
  }

  return dedupeByNamePreferringEdition(matches, preferredEdition)[0] ?? matches[0];
}

/** Every spell the feat's own lines name outright, in the order the source states them. */
export function resolveGrantedFeatSpells(
  feat: Feat,
  spells: readonly Spell[],
  preferredEdition: RulesEdition
): Array<{ name: string; spell?: Spell }> {
  return (feat.grantedSpells ?? []).map((name) => ({
    name,
    spell: findSpellByName(spells, name, preferredEdition)
  }));
}

/** No class list and no school leaves every spell of that level open. */
export function resolveFeatSpellChoiceCandidates(
  choice: { level: number | readonly number[]; classes?: string[]; schools?: string[] },
  spells: readonly Spell[],
  preferredEdition: RulesEdition
): Spell[] {
  const levels = [choice.level].flat();
  const classes = choice.classes?.map((entry) => normalize(entry));
  const schools = choice.schools?.map((entry) => normalize(entry));

  const matching = spells.filter((spell) => {
    if (!levels.includes(spell.level)) return false;
    if (schools?.length && !schools.includes(normalize(spell.school))) return false;
    if (classes?.length) {
      const spellClasses = new Set(spell.classes.map((entry) => normalize(entry)));
      if (!classes.some((entry) => spellClasses.has(entry))) return false;
    }
    return true;
  });

  return dedupeByNamePreferringEdition(matching, preferredEdition)
    .sort((left, right) => left.level - right.level || left.name.localeCompare(right.name));
}

/** The class knows its own options, so the feat carries no copy of the list. */
export function resolveFeatOptionChoicePool(
  choice: FeatOptionChoice,
  classes: readonly Class[],
  preferredEdition: RulesEdition
): FeatureOption[] {
  const wantedClass = normalize(choice.className);
  const candidates = classes.filter((cls) => normalize(cls.name) === wantedClass);
  if (candidates.length === 0) {
    return [];
  }

  // The 2014 and 2024 warlocks both print invocations; take the printing this character plays.
  const ranked = [...candidates].sort((left, right) => {
    const rank = (cls: Class) => (getRulesEdition(cls.sourceId, cls.source) === preferredEdition ? 1 : 0);
    return rank(right) - rank(left);
  });

  for (const cls of ranked) {
    const feature = cls.features.find((entry) => featureNameMatches(entry.name, choice.featureName));
    if (feature?.options?.length) {
      return feature.options;
    }
  }

  return [];
}

export interface FeatSpellEntry {
  /** The spell id where the library knows it, else the name the source printed. */
  id: string;
  name: string;
  level: number;
  spell?: Spell;
  /** The feat that gave it, which is what the sheet labels the row with. */
  featName: string;
}

/** Outside `character.spells`: they count against no known or prepared limit. */
export function resolveFeatSpellEntries(
  feats: readonly Feat[],
  featSpellSelections: Record<string, string[]> | undefined,
  spells: readonly Spell[],
  preferredEdition: RulesEdition
): FeatSpellEntry[] {
  const entries: FeatSpellEntry[] = [];
  const seen = new Set<string>();

  const add = (entry: FeatSpellEntry) => {
    const key = entry.spell?.id ?? normalize(entry.name);
    if (seen.has(key)) return;
    seen.add(key);
    entries.push(entry);
  };

  for (const feat of feats) {
    resolveGrantedFeatSpells(feat, spells, preferredEdition).forEach(({ name, spell }) => {
      add({ id: spell?.id ?? `${feat.id}::${normalize(name)}`, name, level: spell?.level ?? 0, spell, featName: feat.name });
    });

    for (const choice of feat.spellChoices ?? []) {
      for (const spellId of featSpellSelections?.[choice.id] ?? []) {
        const spell = spells.find((entry) => entry.id === spellId);
        add({ id: spellId, name: spell?.name ?? spellId, level: spell?.level ?? choice.level, spell, featName: feat.name });
      }
    }
  }

  return entries;
}

export interface SubclassSpellEntry {
  id: string;
  name: string;
  level: number;
  spell?: Spell;
  subclassName: string;
  /** In a wizard's spellbook, so it still has to be prepared. */
  spellbook?: boolean;
}

/** Outside `character.spells` like a feat's, and resolved in the printing of the class that grants them. */
export function resolveSubclassSpellEntries(
  resolvedClasses: ReadonlyArray<{ entry: { level: number }; cls: Class; subclass?: Subclass }>,
  character: Pick<Character, 'subclassSpellOptions' | 'subclassSpellSelections'>,
  spells: readonly Spell[]
): SubclassSpellEntry[] {
  const { subclassSpellOptions: options, subclassSpellSelections: selections } = character;
  const entries = new Map<string, SubclassSpellEntry>();
  const add = (entry: SubclassSpellEntry) => {
    const key = normalize(entry.name);
    if (!entries.has(key)) entries.set(key, entry);
  };

  for (const resolved of resolvedClasses) {
    const edition = getRulesEdition(resolved.cls.sourceId, resolved.cls.source);
    for (const { name, subclassName } of getActiveSubclassSpells(resolved, options)) {
      const spell = findSpellByName(spells, name, edition);
      add({ id: spell?.id ?? normalize(name), name: spell?.name ?? name, level: spell?.level ?? 0, spell, subclassName });
    }
    for (const choice of getActiveSubclassSpellChoices(resolved, options)) {
      for (const spellId of selections?.[choice.id] ?? []) {
        const spell = spells.find((entry) => entry.id === spellId);
        add({
          id: spellId,
          name: spell?.name ?? spellId,
          level: spell?.level ?? choice.spellLevels[0] ?? 0,
          spell,
          subclassName: resolved.subclass?.name ?? '',
          spellbook: choice.spellbook
        });
      }
    }
  }
  return [...entries.values()];
}

/** By name: the player may have picked the other printing before the subclass granted it. */
export const isSameSpell = (entry: { name: string }, name: string | undefined): boolean =>
  name !== undefined && normalize(entry.name) === normalize(name);

/** Always prepared, which a spell written in the spellbook is not. */
export const isGrantedSpell = (granted: readonly SubclassSpellEntry[], name: string | undefined): boolean =>
  granted.some((entry) => !entry.spellbook && isSameSpell(entry, name));

/** A pick the subclass grants anyway uses up none of the player's own choices. */
export const countedSpellPicks = (
  picks: readonly CharacterSpell[],
  granted: readonly SubclassSpellEntry[],
  getSpellById: (spellId: string) => Spell | undefined
): CharacterSpell[] => picks.filter((pick) => !isGrantedSpell(granted, getSpellById(pick.spellId)?.name));

/** Whether a feat leaves anything for the player to fill in. */
export function featHasPendingChoices(
  feat: Feat,
  selections: {
    featSpellSelections?: Record<string, string[]>;
    selectedOptionIdsFor: (choiceId: string) => string[];
  }
): boolean {
  const spellsOutstanding = (feat.spellChoices ?? []).some(
    (choice) => (selections.featSpellSelections?.[choice.id] ?? []).length < choice.count
  );
  if (spellsOutstanding) return true;

  return (feat.optionChoices ?? []).some(
    (choice) => selections.selectedOptionIdsFor(choice.id).length < choice.count
  );
}

/** Add or remove one spell on a feat's own line, capped at the count the line states. */
export function updateFeatSpellSelection(
  current: Record<string, string[]> | undefined,
  choice: Pick<FeatSpellChoice, 'id' | 'count'>,
  spellId: string
): Record<string, string[]> {
  const existing = current?.[choice.id] ?? [];
  const next = existing.includes(spellId)
    ? existing.filter((entry) => entry !== spellId)
    : [...existing, spellId].slice(-choice.count);

  const updated = { ...current };
  if (next.length === 0) delete updated[choice.id];
  else updated[choice.id] = next;
  return updated;
}
