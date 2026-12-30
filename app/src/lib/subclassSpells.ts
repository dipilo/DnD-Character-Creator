// Type imports only: the bot loads this file through Node's type stripping.
import type { Character, Subclass, SubclassExpandedSpell, SubclassSpellChoice, SubclassSpellGrant } from '@/types/dnd';

type SubclassText = Pick<Subclass, 'name' | 'features' | 'grantedSpells' | 'spellChoices' | 'expandedSpells'>;

const normalize = (value: string) => value.toLowerCase().replaceAll(/[^a-z0-9]+/g, ' ').trim();

/** "3rd: aid, bless" and "3rd | Aid, Bless", the two ways a converted spell table reads. */
const TABLE_ROW = /^\s*(\d{1,2})(?:st|nd|rd|th)\s*[:|]\s*([a-z].*)$/i;
const NAMED_CANTRIPS = /\b(?:learn|know|gain) the ([^.\n]+?) cantrips?\b/gi;
/** "learn the spell X" and "learn the X spell", one spell either way. */
const NAMED_SPELL = /\blearn the (?:spell ([^.,\n]+)|([^.,\n]+?) spell\b)/gi;
/** "Good: cure wounds", one line per alternative. */
const OPTION_LINE = /^\s*([A-Z][a-z]+): ([a-z][^.\n]*)$/;

// A table row keeps its "and": Protection from Evil and Good is one spell.
const splitNames = (list: string, separator: RegExp) =>
  list.replaceAll(/\([^)]*\)/g, '').split(separator).map((name) => name.trim()).filter(Boolean);

/** "arctic, coast, desert, ... or Underdark", the names the table's own headings lost. */
const readOptionNames = (text: string, count: number): string[] => {
  for (const [, list] of text.matchAll(/[—–:-]\s*((?:[a-z]+, )+or [a-z]+)/gi)) {
    const names = list.split(/, (?:or )?/).map((name) => name[0].toUpperCase() + name.slice(1));
    if (names.length === count) return names;
  }
  return Array.from({ length: count }, (_, index) => `Option ${index + 1}`);
};

const readSpellTable = (text: string): SubclassSpellGrant[] => {
  const groups: SubclassSpellGrant[][] = [];
  let previousLevel = Infinity;
  for (const line of text.split('\n')) {
    const row = TABLE_ROW.exec(line);
    if (!row) continue;
    const level = Number(row[1]);
    // A table that starts over is the next alternative, not more of the same list.
    if (level <= previousLevel) groups.push([]);
    previousLevel = level;
    groups.at(-1)?.push(...splitNames(row[2], /,/).map((name) => ({ name, level })));
  }
  if (groups.length < 2) return groups.flat();
  const options = readOptionNames(text, groups.length);
  return groups.flatMap((group, index) => group.map((grant) => ({ ...grant, option: options[index] })));
};

const readOptionLines = (text: string, level: number): SubclassSpellGrant[] => {
  if (!/\blearn an additional spell\b/i.test(text)) return [];
  return text.split('\n').flatMap((line) => {
    const match = OPTION_LINE.exec(line);
    return match ? [{ name: match[2].trim(), level, option: match[1] }] : [];
  });
};

/** The structured field where a source has one, else the table its feature prints. */
export function readSubclassSpellGrants(subclass: SubclassText): SubclassSpellGrant[] {
  if (subclass.grantedSpells) return subclass.grantedSpells;

  const grants = subclass.features.flatMap((feature) => {
    const text = feature.description;
    // An expanded list adds to what can be picked; it grants nothing.
    if (/\bexpanded\b/i.test(`${feature.name} ${text}`) || EXPANDED_LIST.test(text)) return [];
    const table = /spells?\b/i.test(`${feature.name} ${text}`) ? readSpellTable(text) : [];
    const cantrips: SubclassSpellGrant[] = [...text.matchAll(NAMED_CANTRIPS)]
      .flatMap(([, names]) => splitNames(names, /,|\band\b/))
      .map((name) => ({ name, level: feature.level }));
    const spells: SubclassSpellGrant[] = [...text.matchAll(NAMED_SPELL)]
      .map(([, after, before]) => ({ name: (after ?? before).trim(), level: feature.level }));
    return [...table, ...cantrips, ...spells, ...readOptionLines(text, feature.level)];
  });

  const seen = new Set<string>();
  return grants.filter((grant) => {
    const key = `${grant.option ?? ''}|${normalize(grant.name)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const orUndefined = <V>(values: V[]): V[] | undefined => (values.length > 0 ? values : undefined);

const EXPANDED_LIST = /\badded to the \w+ spell list\b/i;

/** "1st: a, b", or a column per alternative under "Spell Level | Genie Spells | Dao Spells". */
const readExpandedSpells = (subclass: SubclassText): SubclassExpandedSpell[] => {
  if (subclass.expandedSpells) return subclass.expandedSpells;
  const found = new Map<string, SubclassExpandedSpell>();
  for (const { description } of subclass.features) {
    if (!EXPANDED_LIST.test(description)) continue;
    let options: Array<string | undefined> = [];
    // The first row can trail the sentence that introduces the table.
    for (const line of description.split(/\n|\.\s+(?=1st:)/)) {
      if (/^\s*spell level\s*\|/i.test(line)) {
        const headings = line.split('|').slice(1).map((heading) => heading.replace(/ spells\s*$/i, '').trim());
        // The first column is the patron's own and applies whichever kind is chosen.
        options = headings.map((heading, index) => (index > 0 ? heading : undefined));
      }
      const row = TABLE_ROW.exec(line);
      row?.[2].split('|').forEach((cell, index) => {
        const option = options[index];
        for (const name of splitNames(cell, /,/)) {
          if (/[a-z]/i.test(name)) found.set(`${option ?? ''}|${normalize(name)}`, { name, ...(option ? { option } : {}) });
        }
      });
    }
  }
  return [...found.values()];
};

const OTHER_CLASS_LIST = /\blearn spells from the (\w+) class\b/gi;

/** Whole class lists a subclass opens, such as the Divine Soul's Cleric list. */
export function getActiveExpandedClasses(resolvedClass: GrantingClass & { subclass?: Pick<Subclass, 'features'> }): string[] {
  const { subclass } = resolvedClass;
  if (!subclass || !hasReachedSubclass(resolvedClass)) return [];
  return subclass.features.flatMap(({ description }) =>
    [...description.matchAll(OTHER_CLASS_LIST)].map(([, name]) => name[0].toUpperCase() + name.slice(1)));
}

/** The first printing that states anything, for the printings of the same subclass that don't. */
const indexByKey = <T, V>(entries: readonly T[], keyOf: (entry: T) => string, read: (entry: T) => readonly V[] | undefined) => {
  const byKey = new Map<string, readonly V[]>();
  for (const entry of entries) {
    const values = read(entry);
    if (values?.length && !byKey.has(keyOf(entry))) byKey.set(keyOf(entry), values);
  }
  return byKey;
};

/** The free 2024 rules name spell tables they don't carry, so the full book's printing fills them. */
export function fillSubclassSpellGrants<T extends SubclassText>(subclasses: readonly T[], keyOf: (subclass: T) => string): T[] {
  const read = subclasses.map((subclass) => ({
    ...subclass,
    // An empty statement is an answer; an empty read of the prose is not.
    grantedSpells: subclass.grantedSpells ?? orUndefined(readSubclassSpellGrants(subclass)),
    expandedSpells: orUndefined(readExpandedSpells(subclass))
  }));
  const granted = indexByKey(read, keyOf, (entry) => entry.grantedSpells);
  const choices = indexByKey(read, keyOf, (entry) => entry.spellChoices);
  const expanded = indexByKey(read, keyOf, (entry) => entry.expandedSpells);
  return read.map((entry) => ({
    ...entry,
    grantedSpells: entry.grantedSpells ?? granted.get(keyOf(entry)),
    spellChoices: entry.spellChoices ?? choices.get(keyOf(entry)),
    expandedSpells: entry.expandedSpells ?? expanded.get(keyOf(entry))
  }));
}

interface GrantingClass {
  entry: { level: number };
  cls: { subclassLevel?: number };
  subclass?: Pick<Subclass, 'id' | 'name' | 'grantedSpells' | 'spellChoices' | 'expandedSpells'>;
}

/** A subclass above the character's level is parked, so it grants nothing yet. */
export const hasReachedSubclass = ({ entry, cls }: Pick<GrantingClass, 'entry' | 'cls'>): boolean =>
  entry.level >= (cls.subclassLevel ?? 0);

export interface ActiveSubclassSpell {
  name: string;
  subclassName: string;
}

export function getActiveSubclassSpells(
  resolvedClass: GrantingClass,
  options: Character['subclassSpellOptions']
): ActiveSubclassSpell[] {
  const { entry, subclass } = resolvedClass;
  if (!subclass?.grantedSpells || !hasReachedSubclass(resolvedClass)) return [];
  const chosen = options?.[subclass.id];
  return subclass.grantedSpells
    .filter((grant) => grant.level <= entry.level && (!grant.option || grant.option === chosen))
    .map((grant) => ({ name: grant.name, subclassName: subclass.name }));
}

/** The subclasses in play that print several lists, for the player to pick one of. */
export function getPendingSubclassSpellLists(resolvedClasses: readonly GrantingClass[]) {
  return resolvedClasses.flatMap((resolved) => {
    const { subclass } = resolved;
    if (!subclass || !hasReachedSubclass(resolved)) return [];
    const options = [...new Set([...(subclass.grantedSpells ?? []), ...(subclass.expandedSpells ?? [])]
      .flatMap((entry) => entry.option ?? []))];
    return options.length > 0 ? [{ subclassId: subclass.id, subclassName: subclass.name, options }] : [];
  });
}

/** The picks a subclass has reached, on the list the player chose where it prints several. */
export function getActiveSubclassSpellChoices(
  resolvedClass: GrantingClass,
  options: Character['subclassSpellOptions']
): SubclassSpellChoice[] {
  const { entry, subclass } = resolvedClass;
  if (!subclass || !hasReachedSubclass(resolvedClass)) return [];
  return (subclass.spellChoices ?? []).filter((choice) =>
    choice.level <= entry.level && (!choice.option || choice.option === options?.[subclass.id]));
}

/** Names a reached subclass adds to what its class can pick from. */
export function getActiveExpandedSpells(
  resolvedClass: GrantingClass,
  options: Character['subclassSpellOptions']
): string[] {
  const { subclass } = resolvedClass;
  if (!subclass || !hasReachedSubclass(resolvedClass)) return [];
  return (subclass.expandedSpells ?? [])
    .filter((entry) => !entry.option || entry.option === options?.[subclass.id])
    .map((entry) => entry.name);
}

const joinOr = (names: readonly string[]) =>
  names.length > 2 ? `${names.slice(0, -1).join(', ')}, or ${names.at(-1)}` : names.join(' or ');

/** "2 Wizard Abjuration spells up to level 2, for your spellbook" */
export function describeSubclassSpellChoice({ count, spellLevels, classes, schools, spellbook }: SubclassSpellChoice): string {
  const plural = count > 1 ? 's' : '';
  const leveled = spellLevels.filter((level) => level > 0);
  const highest = Math.max(0, ...leveled);
  const spells = leveled.length === 1 ? `level ${highest} spell${plural}` : `spell${plural} up to level ${highest}`;
  const nouns = [spellLevels.includes(0) ? `cantrip${plural}` : '', highest > 0 ? spells : ''].filter(Boolean).join(' or ');
  return [count, joinOr(classes ?? []), joinOr(schools ?? []), nouns].filter(Boolean).join(' ')
    + (spellbook ? ', for your spellbook' : '');
}
