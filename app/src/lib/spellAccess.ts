// Which spells a character's classes can pick, asked by the list and by the picks already made.
import type { ResolvedCharacterClass } from '@/lib/builderRules';
import { getActiveExpandedClasses, getActiveExpandedSpells, hasReachedSubclass } from '@/lib/subclassSpells';
import type { Character, Spell } from '@/types/dnd';

export const normalizeSpellName = (value: string) => value.toLowerCase().replaceAll(/[^a-z0-9]+/g, ' ').trim();

export interface SpellAccess {
  /** Class and subclass names whose lists are open, normalized. */
  listNames: ReadonlySet<string>;
  /** Spell name to the class whose list a subclass adds it to, both normalized. */
  expandedSpells: ReadonlyMap<string, string>;
  maxSpellLevel: number;
}

export function buildSpellAccess(
  resolvedClasses: readonly ResolvedCharacterClass[],
  subclassSpellOptions: Character['subclassSpellOptions'],
  rules: { availableClassNames: ReadonlySet<string>; maxSelectableSpellLevel: number }
): SpellAccess {
  const classNames = [...rules.availableClassNames, ...resolvedClasses.flatMap(getActiveExpandedClasses)];
  // Homebrew writes spells for one subclass, so a reached subclass opens a list by its own name.
  const subclassNames = resolvedClasses.flatMap((resolved) =>
    (resolved.subclass && hasReachedSubclass(resolved) ? [resolved.subclass.name] : []));
  return {
    listNames: new Set(classNames.length === 0 ? [] : [...classNames, ...subclassNames].map(normalizeSpellName)),
    expandedSpells: new Map(resolvedClasses.flatMap((resolved) => getActiveExpandedSpells(resolved, subclassSpellOptions)
      .map((name) => [normalizeSpellName(name), normalizeSpellName(resolved.cls.name)]))),
    maxSpellLevel: rules.maxSelectableSpellLevel
  };
}

export const isOnSpellLists = (spell: Pick<Spell, 'name' | 'classes'>, { listNames, expandedSpells }: SpellAccess): boolean =>
  listNames.size > 0
  && (expandedSpells.has(normalizeSpellName(spell.name)) || spell.classes.some((entry) => listNames.has(normalizeSpellName(entry))));

/** Why a pick the character already holds can no longer be made, if it can't. */
export function describeUnavailablePick(
  spell: Pick<Spell, 'name' | 'classes' | 'level'> | undefined,
  access: SpellAccess
): string | undefined {
  if (!spell) return 'Not in your library';
  if (access.listNames.size === 0) return 'No spellcasting class';
  if (!isOnSpellLists(spell, access)) return 'Not on your spell lists';
  if (spell.level > access.maxSpellLevel) return 'Level too high';
  return undefined;
}
