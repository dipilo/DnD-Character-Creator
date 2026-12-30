import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileClock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { dndContent } from '@/data/contentResolvers';
import { hasResumableDraft, hasUnsavedEdits } from '@/lib/builderDraft';
import { confirmReplaceDraft } from '@/lib/builderPrompts';
import { builderStepName, builderStepPath } from '@/lib/builderSteps';
import { cn } from '@/lib/utils';
import { useCharacterStore } from '@/store/characterStore';

/** An unannounced recovered draft reads as the builder having gone wrong. */
export function BuilderDraftBanner({ className, variant }: Readonly<{ className?: string; variant: 'builder' | 'library' }>) {
  const navigate = useNavigate();
  const builderState = useCharacterStore((state) => state.builderState);
  const isEdit = Boolean(builderState.editingCharacterId || builderState.remoteEditing);
  const editsWaiting = useMemo(
    () => isEdit && variant === 'library' && hasUnsavedEdits(builderState),
    [builderState, isEdit, variant],
  );

  // The builder's own header names an edit session; the library speaks up only for one left behind.
  if (isEdit ? !editsWaiting : !hasResumableDraft(builderState)) return null;

  const character = builderState.character;
  const name = character.name?.trim() || 'An unnamed character';
  const species = character.speciesId ? dndContent().getRuntimeSpeciesById(character.speciesId) : undefined;
  const classLabel = character.classes?.[0]
    ? dndContent().getRuntimeClassById(character.classes[0].classId)?.name
    : undefined;
  const descriptors = [species?.name, classLabel].filter(Boolean).join(' ');
  const stepName = builderStepName(builderState.currentStep);
  const summary = descriptors ? `${name}, ${descriptors}` : name;

  return (
    <div role="status" className={cn('flex flex-wrap items-center gap-3 rounded-lg border bg-muted/30 px-3 py-2 text-sm', className)}>
      <FileClock className="h-4 w-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">
        {isEdit ? <>You have unsaved changes to <strong>{name}</strong>.</> : null}
        {!isEdit && variant === 'builder'
          ? <>Picking up your unfinished character, <strong>{summary}</strong>. It is saved on this device until you create it.</>
          : null}
        {!isEdit && variant === 'library'
          ? <>You have an unfinished character, <strong>{summary}</strong>, waiting on the {stepName} step.</>
          : null}
      </span>
      {/* The builder's own header already carries Start Over, so only the library needs buttons. */}
      {variant === 'library' ? (
        <>
          <Button size="sm" onClick={() => navigate(builderStepPath(builderState.currentStep))}>
            Resume
          </Button>
          <Button variant="ghost" size="sm" onClick={() => void confirmReplaceDraft('Keep it')}>
            Discard
          </Button>
        </>
      ) : null}
    </div>
  );
}
