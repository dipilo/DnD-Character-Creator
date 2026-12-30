// Picks a character still holds from a class, species or background it no longer has.
import {
  getAdditionalFeatSelectionLimit,
  getBackgroundSkillChoice,
  getSpeciesFeatSelectionSources,
  isChoicePlaceholderLabel,
  resolveBackgroundGrantedFeat,
  skillNames,
  type ResolvedCharacterClass
} from '@/lib/builderRules';
import type { Background, Character, Feat, Species, SpeciesVariant } from '@/types/dnd';

type ProficiencyKind = keyof Character['proficiencies'];
type SelectionKind = 'backgroundLanguageSelections' | 'backgroundSkillSelections' | 'speciesLanguageSelections' | 'feats';

export interface LeftoverChoice {
  kind: ProficiencyKind | SelectionKind;
  value: string;
  name: string;
  detail: string;
}

const PROFICIENCY_LABELS: ReadonlyArray<readonly [ProficiencyKind, string]> = [
  ['languages', 'Language'],
  ['tools', 'Tool'],
  ['armor', 'Armor'],
  ['weapons', 'Weapon'],
  ['saves', 'Saving throw']
];

const isProficiencyKind = (kind: LeftoverChoice['kind']): kind is ProficiencyKind =>
  kind === 'skills' || PROFICIENCY_LABELS.some(([entry]) => entry === kind);

interface LeftoverContext {
  /** The builder's draft, whose `proficiencies` is the pick layer. */
  character: Partial<Character>;
  resolvedClasses: readonly ResolvedCharacterClass[];
  background?: Background;
  species?: Species;
  variant?: SpeciesVariant;
  feats: Feat[];
}

function leftoverSkills({ character, resolvedClasses }: LeftoverContext): LeftoverChoice[] {
  const cls = resolvedClasses[0]?.cls;
  const known = new Set<string>(skillNames);
  // A class list that isn't plain skill names ("any three") rules nothing out.
  if (!cls || cls.skillChoices.length === 0 || cls.skillChoices.some((skill) => !known.has(skill))) return [];
  return (character.proficiencies?.skills ?? [])
    .filter((skill) => !cls.skillChoices.includes(skill))
    .map((skill) => ({ kind: 'skills', value: skill, name: skill, detail: `Skill, not one ${cls.name} can choose` }));
}

function leftoverFeats({ character, resolvedClasses, background, species, variant, feats }: LeftoverContext): LeftoverChoice[] {
  const granted = resolveBackgroundGrantedFeat(background, feats)?.id;
  const picked = (character.feats ?? []).filter((featId) => featId !== granted);
  const limit = getAdditionalFeatSelectionLimit(
    resolvedClasses.map(({ cls, entry, subclass }) => ({ cls, level: entry.level, subclassId: entry.subclassId, subclass }))
  ) + getSpeciesFeatSelectionSources({ species, variant }).reduce((total, source) => total + source.count, 0);
  if (resolvedClasses.length === 0 || picked.length <= limit) return [];
  return picked.map((featId) => ({
    kind: 'feats',
    value: featId,
    name: feats.find((feat) => feat.id === featId)?.name ?? featId.split('-').join(' '),
    detail: `Feat, ${picked.length} chosen and ${limit} allowed`
  }));
}

export function findLeftoverChoices(context: LeftoverContext): LeftoverChoice[] {
  const { character, background, species } = context;
  const skillChoice = getBackgroundSkillChoice(background);
  const speciesLanguages = (species?.languages ?? []).filter((entry) => isChoicePlaceholderLabel(entry)).length;

  return [
    ...leftoverSkills(context),
    // The builder writes only skills here, so anything else outlived what granted it.
    ...PROFICIENCY_LABELS.flatMap(([kind, label]) => (character.proficiencies?.[kind] ?? []).map((value) => ({
      kind,
      value,
      name: kind === 'saves' ? value.charAt(0).toUpperCase() + value.slice(1) : value,
      detail: `${label}, not granted by your current choices`
    }))),
    ...(character.backgroundLanguageSelections ?? []).slice(background?.languageCount ?? 0).map((value) => ({
      kind: 'backgroundLanguageSelections' as const, value, name: value, detail: 'Language, from an earlier background'
    })),
    ...(character.backgroundSkillSelections ?? [])
      .filter((value, index) => index >= (skillChoice?.count ?? 0) || !skillChoice?.options.includes(value))
      .map((value) => ({
        kind: 'backgroundSkillSelections' as const, value, name: value, detail: 'Skill, from an earlier background'
      })),
    ...(character.speciesLanguageSelections ?? []).slice(speciesLanguages).map((value) => ({
      kind: 'speciesLanguageSelections' as const, value, name: value, detail: 'Language, from an earlier species'
    })),
    ...leftoverFeats(context)
  ];
}

export function removeLeftoverChoices(character: Partial<Character>, leftovers: readonly LeftoverChoice[]): Partial<Character> {
  const patch: Partial<Character> = {};
  for (const { kind, value } of leftovers) {
    if (isProficiencyKind(kind)) {
      const proficiencies = patch.proficiencies ?? character.proficiencies;
      if (proficiencies) {
        patch.proficiencies = { ...proficiencies, [kind]: proficiencies[kind].filter((entry) => entry !== value) };
      }
    } else {
      patch[kind] = (patch[kind] ?? character[kind] ?? []).filter((entry) => entry !== value);
    }
  }
  return patch;
}

/** The old background's picks and free feat go with it; its equipment is marked on the Equipment step. */
export function changeBackground(
  character: Partial<Character>,
  previous: Background | undefined,
  backgroundId: string | undefined,
  feats: Feat[]
): Partial<Character> {
  if (backgroundId !== undefined && backgroundId === character.backgroundId) return {};
  const granted = resolveBackgroundGrantedFeat(previous, feats)?.id;
  return {
    backgroundId,
    backgroundLanguageSelections: [],
    backgroundSkillSelections: [],
    feats: (character.feats ?? []).filter((featId) => featId !== granted)
  };
}
