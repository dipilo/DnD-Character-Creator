// Turning the builder's draft into a saved character, from whichever step asks for it.
import {
  getRuntimeBackgroundById,
  getRuntimeBackgrounds,
  getRuntimeClassById,
  getRuntimeEquipment,
  getRuntimeEquipmentById,
  getRuntimeFeats,
  getRuntimeSpeciesById,
  getRuntimeSpeciesVariant,
  getRuntimeSubclass
} from '@/data';
import {
  applyAbilityScoreBonuses,
  deriveCharacterHitPoints,
  deriveCharacterProficiencies,
  resolveBackgroundGrantedFeat,
  resolveCharacterClasses,
  resolveCharacterEquipment
} from '@/lib/builderRules';
import { updateCharacter as pushCharacter } from '@/lib/api';
import type { CharacterRecord } from '@/lib/api';
import { conflictingRecord } from '@/lib/characterConflict';
import { settleStartingCoins } from '@/lib/startingCoins';
import { useCharacterStore } from '@/store/characterStore';
import { getStoreForDocument } from '@/store/documentStores';
import type { BuilderState, Character } from '@/types/dnd';

type BuiltDocument = { character: Character; problem?: undefined } | { character?: undefined; problem: string };

const comparableName = (name: string) => name.toLowerCase().replaceAll(/[^a-z0-9]+/g, ' ').trim();

export function buildReviewCharacter(state: BuilderState): BuiltDocument {
  const draft = state.character;
  const species = draft.speciesId ? getRuntimeSpeciesById(draft.speciesId) : undefined;
  const variant = draft.speciesId && draft.variantId
    ? getRuntimeSpeciesVariant(draft.speciesId, draft.variantId)
    : undefined;
  const background = draft.backgroundId ? getRuntimeBackgroundById(draft.backgroundId) : undefined;
  const classes = draft.classes ?? [];
  const resolvedClasses = resolveCharacterClasses({
    classes,
    getClassById: getRuntimeClassById,
    getSubclassById: getRuntimeSubclass
  });

  if (!draft.name?.trim()) return { problem: 'Please enter a character name' };
  if (!species || resolvedClasses.length === 0 || !background) {
    return { problem: 'Please complete all required selections' };
  }
  if (state.abilityScoreMethod === 'rolled' && Object.keys(state.rolledScoreAssignments ?? {}).length !== 6) {
    return { problem: 'Assign all rolled ability scores before saving' };
  }

  const proficiencies = deriveCharacterProficiencies({ character: draft, resolvedClasses, background, species, variant });
  const equipmentCatalogue = getRuntimeEquipment();
  const equipment = resolveCharacterEquipment({
    equipment: draft.equipment ?? [],
    getEquipmentById: getRuntimeEquipmentById,
    findEquipmentByName: (name) => equipmentCatalogue.find((entry) => comparableName(entry.name) === comparableName(name)),
    getClassById: getRuntimeClassById,
    getBackgroundById: (backgroundId) => getRuntimeBackgrounds().find((entry) => entry.id === backgroundId)
  });
  const backgroundFeat = resolveBackgroundGrantedFeat(background, getRuntimeFeats());
  const saved = state.editingCharacterId
    ? useCharacterStore.getState().getCharacter(state.editingCharacterId)
    : undefined;
  const now = new Date().toISOString();

  return {
    character: {
      id: saved?.id ?? state.remoteEditing?.id ?? crypto.randomUUID(),
      name: draft.name,
      // Only a document with no portrait keeps the legacy field.
      avatar: draft.portrait?.imageDataUrl ? undefined : draft.avatar,
      speciesId: species.id,
      variantId: variant?.id,
      size: draft.size,
      backgroundId: background.id,
      classes,
      abilityScores: draft.abilityScores || {
        strength: 10,
        dexterity: 10,
        constitution: 10,
        intelligence: 10,
        wisdom: 10,
        charisma: 10
      },
      abilityScoreBonuses: draft.abilityScoreBonuses || {},
      abilityScoreChoiceModes: draft.abilityScoreChoiceModes,
      abilityScoreChoiceSelections: draft.abilityScoreChoiceSelections,
      backgroundLanguageSelections: draft.backgroundLanguageSelections,
      backgroundSkillSelections: draft.backgroundSkillSelections,
      speciesLanguageSelections: draft.speciesLanguageSelections,
      toolProficiencySelections: draft.toolProficiencySelections,
      multiclassSkillSelections: draft.multiclassSkillSelections,
      multiclassPrerequisitesWaived: draft.multiclassPrerequisitesWaived,
      featSpellSelections: draft.featSpellSelections,
      subclassSpellOptions: draft.subclassSpellOptions,
      subclassSpellSelections: draft.subclassSpellSelections,
      expertiseSelections: draft.expertiseSelections,
      abilityScoreMethod: state.abilityScoreMethod,
      rolledScores: state.rolledScores,
      rolledScoreAssignments: state.rolledScoreAssignments,
      // Empty is "every book", which is the absent field; storing it would make a reopened
      // character's picker disagree with the one that built it.
      selectedSourceIds: state.selectedSourceIds.length > 0 ? state.selectedSourceIds : undefined,
      proficiencies: {
        skills: proficiencies.skills,
        tools: proficiencies.tools,
        languages: proficiencies.languages,
        armor: proficiencies.armor,
        weapons: proficiencies.weapons,
        saves: proficiencies.saves
      },
      equipment: draft.equipment || [],
      spells: draft.spells || [],
      feats: Array.from(new Set([...(backgroundFeat ? [backgroundFeat.id] : []), ...(draft.feats || [])])),
      features: draft.features || [],
      hp: deriveCharacterHitPoints({
        classes,
        abilityScores: applyAbilityScoreBonuses(draft.abilityScores, draft.abilityScoreBonuses),
        previousHp: draft.hp,
        getClassById: getRuntimeClassById
      }),
      // Play state is the character's, not the builder's. Rebuilding the document without it would
      // clear a party's death saves and spent slots the moment somebody opened the Review step.
      deathSaves: draft.deathSaves,
      inspiration: draft.inspiration,
      exhaustion: draft.exhaustion,
      conditions: draft.conditions,
      spellSlotsUsed: draft.spellSlotsUsed,
      pactSlotsUsed: draft.pactSlotsUsed,
      classResourcesUsed: draft.classResourcesUsed,
      activeEffects: draft.activeEffects,
      concentration: draft.concentration,
      wildShape: draft.wildShape,
      ...settleStartingCoins(draft, equipment),
      alignment: draft.alignment,
      personality: draft.personality,
      appearance: draft.appearance,
      faction: draft.faction,
      portrait: draft.portrait,
      notes: draft.notes,
      createdAt: saved?.createdAt ?? (state.remoteEditing ? draft.createdAt : undefined) ?? now,
      updatedAt: now
    }
  };
}

export type BuilderSaveResult =
  | { status: 'saved'; character: Character }
  | { status: 'refused'; problem: string; detail?: string }
  | { status: 'conflict'; theirs: CharacterRecord };

/** Writes the draft wherever it came from. The caller resets the builder and navigates. */
export async function saveBuilderDraft(overVersion?: number): Promise<BuilderSaveResult> {
  const store = useCharacterStore.getState();
  const state = store.builderState;
  const built = buildReviewCharacter(state);
  if (!built.character) return { status: 'refused', problem: built.problem };
  const { character } = built;

  if (state.remoteEditing) {
    try {
      const adapter = getStoreForDocument(character);
      await pushCharacter(state.remoteEditing.id, overVersion ?? state.remoteEditing.version, {
        name: adapter.nameOf(character),
        // The summary is the client's to write: a push that omits it leaves the party list showing
        // a stale level.
        summary: await adapter.describe(character),
        data: character
      });
      return { status: 'saved', character };
    } catch (error) {
      const theirs = conflictingRecord(error);
      if (theirs) return { status: 'conflict', theirs };
      return {
        status: 'refused',
        problem: 'Could not save that character',
        detail: error instanceof Error ? error.message : 'The server refused the write.'
      };
    }
  }

  if (state.editingCharacterId && store.getCharacter(state.editingCharacterId)) {
    store.updateCharacter(character);
    return { status: 'saved', character };
  }

  store.addCharacter(character);
  // Recorded as an intent: the character may not have synced, and the builder works offline.
  if (state.forCampaignId) {
    store.setPendingSeat(character.id, { campaignId: state.forCampaignId, playerId: state.forPlayerId ?? null });
  }
  return { status: 'saved', character };
}
