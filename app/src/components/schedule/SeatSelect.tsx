import type { Player } from '@/lib/api';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { UNSEATED, playerLabel } from '@/pages/campaign/useCampaignData';

interface SeatSelectProps {
  id: string;
  seats: Player[];
  value: string;
  onChange: (value: string) => void;
}

export function SeatSelect({ id, seats, value, onChange }: Readonly<SeatSelectProps>) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>Seat</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-full coarse:min-h-11">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={UNSEATED}>No seat, just at the table</SelectItem>
          {seats.map((player) => (
            <SelectItem key={player.id} value={String(player.id)}>
              {playerLabel(player)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <p className="text-xs text-muted-foreground">
        A seat is a roster entry. You can use the one you hold, or any of them if you run the
        campaign.
      </p>
    </div>
  );
}
