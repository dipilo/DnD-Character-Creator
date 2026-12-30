import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { listCharacters, setCharacterSeat } from '@/lib/api';
import type { CharacterRecordSummary, Player } from '@/lib/api';
import type { GameSystemId } from '@/data/gameSystems';
import { getStoreHolding } from '@/store/documentStores';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { SeatSelect } from '@/components/schedule/SeatSelect';
import { UNSEATED, playerLabel, seatIdFromValue } from '@/pages/campaign/useCampaignData';

interface AttachCharacterFormProps {
  campaignId: number;
  /** Only seats the server lets this reader use. */
  seats: Player[];
  /** The campaign's game. A table plays one, so only its characters are offered a seat. */
  systemId: GameSystemId;
  systemName: string;
  defaultPlayerId: number | null;
  /** Opened from one empty seat, which leaves nothing to pick but the character. */
  fixedSeat?: Player;
  alreadyAttached: string[];
  onOpenChange: (open: boolean) => void;
  onAttached: () => void;
}

/** Lists from the server: a character must exist there before it can hold a seat. */
export function AttachCharacterDialog({ open, ...form }: Readonly<AttachCharacterFormProps & { open: boolean }>) {
  // Remounting on each open resets the form.
  return open ? <AttachCharacterForm {...form} /> : null;
}

function AttachCharacterForm({
  campaignId,
  seats,
  systemId,
  systemName,
  defaultPlayerId,
  fixedSeat,
  alreadyAttached,
  onOpenChange,
  onAttached,
}: Readonly<AttachCharacterFormProps>) {
  const [mine, setMine] = useState<CharacterRecordSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [characterId, setCharacterId] = useState('');
  const [seat, setSeat] = useState(defaultPlayerId ? String(defaultPlayerId) : UNSEATED);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    listCharacters()
      .then((characters) => {
        if (!cancelled) setMine(characters);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setMine([]);
        setError(e instanceof Error ? e.message : 'Could not load your characters.');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const attached = new Set(alreadyAttached);
  // The system comes from whichever local cache holds the id; an unknown id is offered.
  const available = (mine ?? []).filter((character) => {
    if (attached.has(character.id)) return false;
    const holder = getStoreHolding(character.id);
    return !holder || holder.systemId === systemId;
  });

  const handleAttach = async () => {
    if (!characterId) return;
    setSaving(true);
    try {
      await setCharacterSeat(characterId, {
        campaign_id: campaignId,
        player_id: fixedSeat ? fixedSeat.id : seatIdFromValue(seat),
      });
      toast.success('Character attached to this campaign');
      onAttached();
    } catch (e) {
      toast.error('Could not attach that character', { description: e instanceof Error ? e.message : undefined });
    } finally {
      setSaving(false);
    }
  };

  let body;
  if (mine === null) {
    body = (
      <output className="flex items-center gap-2 text-sm text-muted-foreground">
        <Spinner className="size-4" />
        Loading your characters...
      </output>
    );
  } else if (available.length === 0) {
    const nothingLeft = fixedSeat
      ? `You have no synced ${systemName} characters.`
      : `Every ${systemName} character you have synced is already at this table.`;
    body = (
      <p className="text-sm text-muted-foreground">
        {error ?? `${nothingLeft} Characters have to sync before they can take a seat.`}
      </p>
    );
  } else {
    body = (
      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="attach-character">Character</Label>
          <Select value={characterId} onValueChange={setCharacterId}>
            <SelectTrigger id="attach-character" className="w-full coarse:min-h-11">
              <SelectValue placeholder="Choose one of your characters" />
            </SelectTrigger>
            <SelectContent>
              {available.map((character) => (
                <SelectItem key={character.id} value={character.id}>
                  {character.name ?? 'Unnamed character'}
                  {character.summary ? `, ${character.summary}` : ''}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {fixedSeat ? null : <SeatSelect id="attach-seat" seats={seats} value={seat} onChange={setSeat} />}
      </div>
    );
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{fixedSeat ? `Attach a character to ${playerLabel(fixedSeat)}` : 'Attach a character'}</DialogTitle>
          <DialogDescription>
            The campaign's members will be able to read the sheet. Detaching takes it back out
            of view.
          </DialogDescription>
        </DialogHeader>
        {body}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleAttach} disabled={!characterId || saving}>
            {saving ? 'Attaching...' : 'Attach'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
