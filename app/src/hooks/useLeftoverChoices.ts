import { useMemo } from 'react';
import {
  getRuntimeBackgroundById,
  getRuntimeClassById,
  getRuntimeSpeciesById,
  getRuntimeSpeciesVariant,
  getRuntimeSpellById,
  getRuntimeSubclass,
  useContentLibrary
} from '@/data';
import { getSpellcastingRulesSummary, resolveCharacterClasses } from '@/lib/builderRules';
import { isGrantedSpell, resolveSubclassSpellEntries } from '@/lib/featGrants';
import { findLeftoverChoices } from '@/lib/leftoverChoices';
import { buildSpellAccess, describeUnavailablePick } from '@/lib/spellAccess';
import { isLeftoverGrant } from '@/lib/startingEquipment';
import type { Character } from '@/types/dnd';

export function useLeftoverChoices(character: Partial<Character>) {
  const { feats, spells } = useContentLibrary();

  return useMemo(() => {
    const { speciesId, variantId, backgroundId, subclassSpellOptions, subclassSpellSelections } = character;
    const resolvedClasses = resolveCharacterClasses({
      classes: character.classes ?? [],
      getClassById: getRuntimeClassById,
      getSubclassById: getRuntimeSubclass
    });
    const background = backgroundId ? getRuntimeBackgroundById(backgroundId) : undefined;
    const species = speciesId ? getRuntimeSpeciesById(speciesId) : undefined;
    // With no class, or an owner whose book is missing, everything would read as left over.
    const unresolved = resolvedClasses.length !== (character.classes ?? []).length
      || Boolean(backgroundId && !background)
      || Boolean(speciesId && !species);
    if (resolvedClasses.length === 0 || unresolved) return { choices: [], spellCount: 0, equipmentCount: 0 };

    const choices = findLeftoverChoices({
      character,
      resolvedClasses,
      background,
      species,
      variant: speciesId && variantId ? getRuntimeSpeciesVariant(speciesId, variantId) : undefined,
      feats
    });

    const rules = getSpellcastingRulesSummary({
      selectedClasses: resolvedClasses.map(({ entry, cls, subclass }) => ({ cls, level: entry.level, subclassId: entry.subclassId, subclass })),
      selectedSpells: [],
      getSpellById: getRuntimeSpellById
    });
    const access = buildSpellAccess(resolvedClasses, subclassSpellOptions, rules);
    const granted = resolveSubclassSpellEntries(resolvedClasses, { subclassSpellOptions, subclassSpellSelections }, spells);
    const spellCount = (character.spells ?? []).filter(({ spellId }) => {
      const spell = getRuntimeSpellById(spellId);
      return isGrantedSpell(granted, spell?.name) || describeUnavailablePick(spell, access) !== undefined;
    }).length;

    const equipmentCount = (character.equipment ?? []).filter(({ equipmentId }) => isLeftoverGrant(equipmentId, {
      classIds: resolvedClasses.map(({ cls }) => cls.id),
      backgroundId,
      resolveClassId: (classId) => getRuntimeClassById(classId)?.id
    })).length;

    return { choices, spellCount, equipmentCount };
  }, [character, feats, spells]);
}
