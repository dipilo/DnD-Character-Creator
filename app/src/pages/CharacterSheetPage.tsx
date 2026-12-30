import { useParams, useNavigate } from 'react-router-dom';
import { useCharacterStore } from '@/store/characterStore';
import { Button } from '@/components/ui/button';
import { ArrowLeft, FileDown, Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { CharacterSheetView } from '@/components/character/CharacterSheetView';
import { CharacterSharingDialog } from '@/components/character/CharacterSharingDialog';
import { useAuthStore } from '@/store/authStore';
import { exportCharacterToFillablePdf } from '@/lib/characterPdf';
import { confirmReplaceDraft } from '@/lib/builderPrompts';
import { getStoreForDocument } from '@/store/documentStores';
import { useRollAttribution } from '@/hooks/useRollAttribution';
import type { Character } from '@/types/dnd';

/** The lookup, the owner-only actions, and the one place the sheet's edits are written. */
export function CharacterSheetPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const character = useCharacterStore((state) => (id ? state.characters.find((entry) => entry.id === id) : undefined));
  const deleteCharacter = useCharacterStore((state) => state.deleteCharacter);
  const loadCharacterIntoBuilder = useCharacterStore((state) => state.loadCharacterIntoBuilder);
  // Sharing is a server-side fact, so there is nothing to offer a signed-out builder: its
  // characters live only in this browser until an account exists to attach them to.
  const signedIn = useAuthStore((state) => Boolean(state.user));

  // While this sheet is open, rolls made from it are attributed to the character in the table's
  // session feed.
  useRollAttribution(character?.name);

  if (!character) {
    return (
      <div className="py-20 text-center">
        <p className="text-muted-foreground">Character not found.</p>
        <Button onClick={() => navigate('/characters')} className="mt-4">
          Back to My Characters
        </Button>
      </div>
    );
  }

  /** Open the builder on a particular step. The character has to be loaded into it first. */
  const handleOpenBuilder = async (path: string) => {
    if (!await confirmReplaceDraft()) return;
    if (!loadCharacterIntoBuilder(character.id)) {
      toast.error('Character could not be opened in the builder');
      return;
    }

    navigate(path);
  };

  const handleEdit = () => void handleOpenBuilder('/builder/review');

  const handleDelete = () => {
    if (confirm(`Are you sure you want to delete ${character.name}?`)) {
      deleteCharacter(character.id);
      toast.success('Character deleted');
      navigate('/characters');
    }
  };

  /** A patch applied to the stored document, so the sync layer pushes it. */
  const handleChange = (patch: Partial<Character>) => {
    getStoreForDocument(character).applyPatch(character.id, patch);
  };

  const handleExportPDF = async () => {
    try {
      await exportCharacterToFillablePdf(character);
      toast.success('PDF exported');
    } catch (error) {
      console.error(error);
      toast.error('PDF export failed');
    }
  };

  return (
    <CharacterSheetView
      character={character}
      onChange={handleChange}
      onOpenBuilder={(path) => void handleOpenBuilder(path)}
      leading={(
        <Button variant="outline" size="sm" className="coarse:min-h-11" onClick={() => navigate('/characters')}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back
        </Button>
      )}
      actions={(
        <>
          <Button size="sm" className="min-h-11" onClick={handleEdit}>
            <Pencil className="mr-2 h-4 w-4" />
            Edit
          </Button>
          {signedIn ? <CharacterSharingDialog characterId={character.id} characterName={character.name} /> : null}
          <Button size="sm" variant="outline" className="min-h-11" onClick={handleExportPDF}>
            <FileDown className="mr-2 h-4 w-4" />
            Export PDF
          </Button>
          <Button size="sm" variant="destructive" className="min-h-11" onClick={handleDelete}>
            <Trash2 className="mr-2 h-4 w-4" />
            Delete
          </Button>
        </>
      )}
    />
  );
}
