// Persisted with the character cache; this decides what may be restored.

import type { BuilderState } from '@/types/dnd';

/** Opening the builder and leaving is not unfinished work. */
export function hasResumableDraft(state: BuilderState | undefined): boolean {
  const character = state?.character;
  if (!character) return false;
  return Boolean(
    character.speciesId
    || character.backgroundId
    || character.name?.trim()
    || (character.classes?.length ?? 0) > 0,
  );
}

/** Recomputed on every edit, so a difference here is not the player's. */
const DERIVED_FIELDS = new Set(['hp', 'abilityScoreBonuses', 'updatedAt']);

const isBlank = (value: unknown) =>
  value === undefined || value === null || value === ''
  || (typeof value === 'object' && Object.keys(value).length === 0);

/** Keys sorted and blanks dropped: picking a skill and unpicking it is no change. */
function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .map(([key, entry]) => [key, canonicalize(entry)] as const)
      .filter(([, entry]) => !isBlank(entry))
      .sort(([left], [right]) => (left < right ? -1 : 1)),
  );
}

/** A hash, since the draft is persisted and a second copy would hold the portrait twice. */
export function fingerprintDraft(state: BuilderState): string {
  const character = Object.fromEntries(
    Object.entries(state.character).filter(([key]) => !DERIVED_FIELDS.has(key)),
  );
  const text = JSON.stringify(canonicalize({
    character,
    method: state.abilityScoreMethod,
    rolled: state.rolledScores,
    assigned: state.rolledScoreAssignments,
    sources: state.selectedSourceIds,
  }));
  let hash = 5381;
  for (let index = 0; index < text.length; index += 1) {
    hash = Math.imul(hash, 33) ^ (text.codePointAt(index) ?? 0);
  }
  return `${text.length}:${hash}`;
}

/** A session stored before baselines existed reads as changed, which only costs a question. */
export function hasUnsavedEdits(state: BuilderState): boolean {
  if (!state.editingCharacterId && !state.remoteEditing) return false;
  return state.editBaseline !== fingerprintDraft(state);
}

/** A grant edit never resumes: its stored version is exactly what a reload stales. */
export function restorableBuilderState(stored: unknown, fallback: BuilderState): BuilderState {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return fallback;
  const draft = stored as Partial<BuilderState>;
  if (draft.remoteEditing) return fallback;
  if (!draft.character || typeof draft.character !== 'object' || Array.isArray(draft.character)) return fallback;

  const proficiencies = draft.character.proficiencies;
  const usableProficiencies = proficiencies && typeof proficiencies === 'object' && !Array.isArray(proficiencies);

  return {
    ...fallback,
    ...draft,
    remoteEditing: undefined,
    character: {
      ...fallback.character,
      ...draft.character,
      proficiencies: usableProficiencies ? proficiencies : fallback.character.proficiencies,
    },
    selectedSourceIds: Array.isArray(draft.selectedSourceIds) ? draft.selectedSourceIds : fallback.selectedSourceIds,
  };
}
