// The library loads on demand: campaign pages ask these questions without otherwise needing it.
import { toast } from 'sonner';
import { hasResumableDraft, hasUnsavedEdits } from '@/lib/builderDraft';
import { useCharacterStore } from '@/store/characterStore';
import { askAboutUnsavedWork, type UnsavedPrompt } from '@/store/unsavedWork';

const isEditSession = () => {
  const { editingCharacterId, remoteEditing } = useCharacterStore.getState().builderState;
  return Boolean(editingCharacterId || remoteEditing);
};

const draftName = () => useCharacterStore.getState().builderState.character.name?.trim() || 'this character';

const discardDraft = () => useCharacterStore.getState().resetBuilder();

export async function saveDraftFromPrompt(): Promise<boolean> {
  const { saveBuilderDraft } = await import('@/lib/builderSession');
  const editing = isEditSession();
  const result = await saveBuilderDraft();
  if (result.status === 'conflict') {
    toast.error('Someone else saved this character', {
      description: 'Press Save Changes on the Review step to choose which version to keep.',
    });
    return false;
  }
  if (result.status === 'refused') {
    toast.error(result.problem, { description: result.detail });
    return false;
  }
  toast.success(`${result.character.name} ${editing ? 'updated' : 'created'}`);
  discardDraft();
  return true;
}

export function editSessionPrompt(): UnsavedPrompt {
  return {
    title: `Save changes to ${draftName()}?`,
    description: 'Your edits are not on the character yet.',
    save: saveDraftFromPrompt,
    discard: discardDraft,
  };
}

/** Before anything empties the builder or loads another character into it. */
export async function confirmReplaceDraft(cancelLabel = 'Cancel'): Promise<boolean> {
  const state = useCharacterStore.getState().builderState;
  if (isEditSession()) {
    return hasUnsavedEdits(state)
      ? askAboutUnsavedWork({ ...editSessionPrompt(), discardLabel: 'Discard changes', cancelLabel })
      : true;
  }
  if (!hasResumableDraft(state)) return true;

  const { buildReviewCharacter } = await import('@/lib/builderSession');
  const complete = Boolean(buildReviewCharacter(state).character);
  return askAboutUnsavedWork({
    title: `Discard ${draftName()}?`,
    description: complete
      ? 'It has not been created yet, and the builder holds one character at a time.'
      : 'It is unfinished, and the builder holds one character at a time.',
    save: complete ? saveDraftFromPrompt : undefined,
    saveLabel: 'Create character',
    discard: discardDraft,
    discardLabel: 'Discard',
    cancelLabel,
  });
}
