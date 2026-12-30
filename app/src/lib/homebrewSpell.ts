import { spellSchema } from '@/lib/canonicalContent';
import { parseDiceNotation } from '@/lib/diceNotation';
import type { AbilityScores, Spell, SpellEffect } from '@/types/dnd';

export interface SpellDraft {
  id: string;
  name: string;
  level: string;
  school: string;
  castingTime: string;
  range: string;
  verbal: boolean;
  somatic: boolean;
  material: boolean;
  materialText: string;
  /** "10 gp", "one Hit Die": costs the books have no letter for. */
  otherComponents: string;
  duration: string;
  description: string;
  higherLevels: string;
  classes: string;
  ritual: boolean;
  concentration: boolean;
  attack: '' | NonNullable<SpellEffect['attack']>;
  saves: Array<keyof AbilityScores>;
  dice: string;
  damageTypes: string;
  healing: boolean;
  upcastDice: string;
  tierDice: string;
}

export const splitCsv = (value: string) => value.split(',').map((entry) => entry.trim()).filter(Boolean);

// Unicode-aware, or a name in another alphabet slugs to an empty id.
export const slugify = (value: string) =>
  value.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).join('-');

export const createEmptySpellDraft = (): SpellDraft => ({
  id: '',
  name: '',
  level: '0',
  school: '',
  castingTime: '1 action',
  range: '',
  verbal: false,
  somatic: false,
  material: false,
  materialText: '',
  otherComponents: '',
  duration: 'Instantaneous',
  description: '',
  higherLevels: '',
  classes: '',
  ritual: false,
  concentration: false,
  attack: '',
  saves: [],
  dice: '',
  damageTypes: '',
  healing: false,
  upcastDice: '',
  tierDice: ''
});

/** A comma inside the material's parenthetical is part of it, not a separator. */
export const splitComponents = (value: string) => {
  const entries: string[] = [];
  let depth = 0;
  let current = '';
  for (const character of value) {
    if (character === '(') depth += 1;
    if (character === ')') depth = Math.max(0, depth - 1);
    if (character === ',' && depth === 0) {
      entries.push(current);
      current = '';
      continue;
    }
    current += character;
  }
  entries.push(current);
  return entries.map((entry) => entry.trim()).filter(Boolean);
};

type ComponentFields = Pick<SpellDraft, 'verbal' | 'somatic' | 'material' | 'materialText' | 'otherComponents'>;

export const readComponents = (components: readonly string[]): ComponentFields => {
  const fields: ComponentFields = { verbal: false, somatic: false, material: false, materialText: '', otherComponents: '' };
  const others: string[] = [];
  // Imported packs split the material at its own commas, so put it back together first.
  for (const component of splitComponents(components.join(', '))) {
    const letter = component.toUpperCase();
    if (letter === 'V') fields.verbal = true;
    else if (letter === 'S') fields.somatic = true;
    else if (/^M(?:\s*\(|$)/i.test(component)) {
      fields.material = true;
      const open = component.indexOf('(');
      if (open >= 0) fields.materialText = component.slice(open + 1, component.endsWith(')') ? -1 : undefined).trim();
    } else others.push(component);
  }
  return { ...fields, otherComponents: others.join(', ') };
};

const writeComponents = (draft: SpellDraft): string[] => {
  const material = draft.materialText.trim();
  return [
    ...(draft.verbal ? ['V'] : []),
    ...(draft.somatic ? ['S'] : []),
    ...(draft.material ? [material ? `M (${material})` : 'M'] : []),
    ...splitComponents(draft.otherComponents)
  ];
};

export const createSpellDraft = (entry?: Spell): SpellDraft => {
  if (!entry) return createEmptySpellDraft();
  const { effect = {} } = entry;
  return {
    ...readComponents(entry.components),
    id: entry.id,
    name: entry.name,
    level: String(entry.level),
    school: entry.school,
    castingTime: entry.castingTime,
    range: entry.range,
    duration: entry.duration,
    description: entry.description,
    higherLevels: entry.higherLevels ?? '',
    classes: entry.classes.join(', '),
    ritual: entry.ritual,
    concentration: entry.concentration,
    attack: effect.attack ?? '',
    saves: effect.saves ?? [],
    dice: effect.dice ?? '',
    damageTypes: effect.damageTypes?.join(', ') ?? '',
    healing: effect.healing ?? false,
    upcastDice: effect.upcastDice ?? '',
    tierDice: effect.tierDice?.join(', ') ?? ''
  };
};

const compactDice = (value: string) => value.replaceAll(/\s+/g, '').toLowerCase();

const isDice = (value: string) => /^[\dd+-]+$/.test(value) && parseDiceNotation(value) !== null;

const buildEffect = (draft: SpellDraft): SpellEffect | undefined => {
  const isCantrip = Number(draft.level) === 0;
  const dice = compactDice(draft.dice);
  const upcastDice = isCantrip ? '' : compactDice(draft.upcastDice);
  const tierDice = isCantrip ? splitCsv(draft.tierDice).map(compactDice) : [];
  const damageTypes = splitCsv(draft.damageTypes);
  const effect: SpellEffect = {
    ...(draft.attack ? { attack: draft.attack } : {}),
    ...(draft.saves.length > 0 ? { saves: draft.saves } : {}),
    ...(dice ? { dice } : {}),
    ...(damageTypes.length > 0 ? { damageTypes } : {}),
    ...(draft.healing ? { healing: true } : {}),
    ...(upcastDice ? { upcastDice } : {}),
    ...(tierDice.length > 0 ? { tierDice } : {})
  };
  return Object.keys(effect).length > 0 ? effect : undefined;
};

/** Unvalidated, so the preview can follow a half-written spell. */
export const previewSpell = (draft: SpellDraft): Spell => ({
  id: draft.id.trim() || `homebrew-${slugify(draft.name)}`,
  name: draft.name.trim(),
  level: Number(draft.level),
  school: draft.school.trim(),
  castingTime: draft.castingTime.trim(),
  range: draft.range.trim(),
  components: writeComponents(draft),
  duration: draft.duration.trim(),
  description: draft.description.trim(),
  higherLevels: draft.higherLevels.trim() || undefined,
  effect: buildEffect(draft),
  ritual: draft.ritual,
  concentration: draft.concentration,
  classes: splitCsv(draft.classes),
  source: 'Homebrew',
  sourceId: 'homebrew'
});

const REQUIRED_FIELDS = [
  ['name', 'Name'],
  ['school', 'School'],
  ['castingTime', 'Casting Time'],
  ['range', 'Range'],
  ['duration', 'Duration'],
  ['description', 'Description']
] as const;

export const missingSpellFields = (draft: SpellDraft): string[] =>
  REQUIRED_FIELDS.filter(([field]) => !draft[field].trim()).map(([, label]) => label);

export const spellDraftToEntry = (draft: SpellDraft): Spell => {
  const missing = missingSpellFields(draft);
  if (missing.length > 0) throw new Error(`Fill in: ${missing.join(', ')}.`);

  const spell = previewSpell(draft);
  const { dice, upcastDice, tierDice = [] } = spell.effect ?? {};
  const stated = [dice, upcastDice, ...tierDice].filter((value): value is string => Boolean(value));
  const invalid = stated.find((value) => !isDice(value));
  if (invalid) throw new Error(`"${invalid}" isn't dice. Use a form like 2d6 or 1d8+3.`);
  if (!dice && stated.length > 0) throw new Error('Add the starting dice before the scaling dice.');
  if (upcastDice && !/^\d*d\d+$/.test(upcastDice)) throw new Error('Dice per slot level take one kind of die, like 1d6.');
  if (tierDice.length > 3) throw new Error('Cantrip dice step up three times: at 5th, 11th and 17th level.');

  const result = spellSchema.safeParse(spell);
  if (!result.success) throw new Error(result.error.issues[0]?.message ?? 'Spell validation failed.');
  return result.data;
};
