import { useState } from 'react';
import { toast } from 'sonner';
import { setCharacterSeat } from '@/lib/api';
import type { CampaignCharacterSummary, Player } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { SeatSelect } from '@/components/schedule/SeatSelect';
import { UNSEATED, seatIdFromValue } from '@/pages/campaign/useCampaignData';

interface ChangeSeatDialogProps {
  campaignId: number;
  character: CampaignCharacterSummary;
  /** Only seats the server lets this reader use. */
  seats: Player[];
  onClose: () => void;
  onChanged: () => void;
}

export function ChangeSeatDialog({ campaignId, character, seats, onClose, onChanged }: Readonly<ChangeSeatDialogProps>) {
  // A seat this reader can no longer use is not in the list, so it can't be the starting value.
  const held = seats.some((seat) => seat.id === character.player_id) ? String(character.player_id) : UNSEATED;
  const [seat, setSeat] = useState(held);
  const [saving, setSaving] = useState(false);
  const name = character.name ?? 'That character';
  const unchanged = seatIdFromValue(seat) === character.player_id;

  const handleSave = async () => {
    setSaving(true);
    try {
      await setCharacterSeat(character.id, { campaign_id: campaignId, player_id: seatIdFromValue(seat) });
      toast.success(seat === UNSEATED ? `${name} has no seat now` : `${name} changed seat`);
      onChanged();
    } catch (e) {
      toast.error('Could not change that seat', { description: e instanceof Error ? e.message : undefined });
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Change seat</DialogTitle>
          <DialogDescription>{name} stays in this party either way.</DialogDescription>
        </DialogHeader>
        <SeatSelect id="change-seat" seats={seats} value={seat} onChange={setSeat} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSave} disabled={saving || unchanged}>{saving ? 'Saving...' : 'Save'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
