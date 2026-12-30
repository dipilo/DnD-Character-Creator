import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { FilePlus2, Pencil, Plus, Trash2, Upload, UserCheck, UserPlus, UserRoundPlus } from 'lucide-react';
import { toast } from 'sonner';
import { claimPlayer, deletePlayer, parseAllowedSourceIds, unclaimPlayer } from '@/lib/api';
import type { Player } from '@/lib/api';
import { getGameSystem } from '@/data/gameSystems';
import { AttachCharacterDialog } from '@/components/schedule/AttachCharacterDialog';
import { DdbSeedDialog } from '@/components/schedule/DdbSeedDialog';
import { OwnAutoClaimField } from '@/components/schedule/OwnAutoClaimField';
import { PlayerEditorDialog } from '@/components/schedule/PlayerEditorDialog';
import { SheetImportDialog } from '@/components/schedule/SheetImportDialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Spinner } from '@/components/ui/spinner';
import { describeTimeZone } from '@/lib/timezones';
import { isCampaignOwner, memberCan, membershipPlayerId, useCampaignStore } from '@/store/campaignStore';
import { playerLabel, usableSeats, useCampaignCharacters, useCampaignId, useRoster } from '@/pages/campaign/useCampaignData';

interface EmptySeatNoteProps {
  player: Player;
  onSeed: () => void;
  /** Absent for a seat this reader may not put a character in. */
  onAttach?: () => void;
}

/** A legacy `ddb_json` seat gets a way out rather than rendering the blob as a sheet. */
function EmptySeatNote({ player, onSeed, onAttach }: Readonly<EmptySeatNoteProps>) {
  const attachButton = onAttach ? (
    <Button size="sm" variant="outline" className="coarse:min-h-11" onClick={onAttach}>
      <UserRoundPlus className="h-4 w-4" />
      Attach a character
    </Button>
  ) : null;

  if (!player.ddb_json) {
    return (
      <div className="space-y-1.5">
        <p className="text-xs text-muted-foreground">No character in this seat yet.</p>
        {attachButton}
      </div>
    );
  }
  return (
    <div className="space-y-1.5 rounded-md border border-dashed p-2">
      <p className="text-xs text-muted-foreground">
        No builder character yet. This seat still carries a D&D Beyond import.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" className="coarse:min-h-11" onClick={onSeed}>
          <FilePlus2 className="h-4 w-4" />
          Start from it
        </Button>
        {attachButton}
      </div>
    </div>
  );
}

export function RosterPage() {
  const campaignId = useCampaignId();
  const campaigns = useCampaignStore((state) => state.campaigns);
  const membership = useCampaignStore((state) => state.membership);
  const { players, loading, error, reload, replacePlayer } = useRoster(campaignId);
  // Phase 5: a seat shows the character sitting in it — a real builder sheet, not the D&D Beyond
  // blob the scheduler used to keep on `players.ddb_json`.
  const { characterForPlayer, loading: loadingParty, error: partyError, reload: reloadParty } = useCampaignCharacters(campaignId);
  const [editing, setEditing] = useState<Player | 'new' | null>(null);
  const [importing, setImporting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<Player | null>(null);
  const [attachingTo, setAttachingTo] = useState<Player | null>(null);
  const [seeding, setSeeding] = useState<Player | null>(null);

  // One clock reading for the page: a zone's offset line must not be recomputed per render.
  const now = useMemo(() => new Date(), []);
  const campaign = campaigns.find((c) => c.id === campaignId) ?? null;
  const allowedSourceIds = parseAllowedSourceIds(campaign);
  const system = getGameSystem(campaign?.system_id);

  const ownSeatId = membershipPlayerId(membership);
  const isOwner = isCampaignOwner(membership);
  // A party that hasn't loaded can't say a seat is empty.
  const attachableSeats = loadingParty || partyError ? [] : usableSeats(players, membership);
  const canAdd = memberCan(membership, 'can_create_players');
  const canDeleteAny = memberCan(membership, 'can_delete_players');
  const canImport = isOwner || (canAdd && canDeleteAny);

  // Holding a seat is not the same as being allowed to change it: the server checks the flag too,
  // so a button shown without it would only ever produce a 403.
  const canEditSelf = memberCan(membership, 'can_edit_self');
  const canReleaseSelf = memberCan(membership, 'players_self_delete');
  const canEdit = (player: Player) => isOwner || (player.id === ownSeatId && canEditSelf);
  const canDelete = (player: Player) => canDeleteAny || (player.id === ownSeatId && canReleaseSelf);
  const canRelease = (player: Player) =>
    (isOwner && player.is_claimed) || (player.id === ownSeatId && canReleaseSelf);

  const handleClaim = async (player: Player) => {
    try {
      const claimed = await claimPlayer(campaignId, { player_id: player.id });
      replacePlayer(claimed);
      toast.success(`You now hold ${playerLabel(claimed)}`);
      // The membership row gained a player_id; the permission helpers read it.
      void useCampaignStore.getState().loadMembership(campaignId);
      // A seat released earlier and claimed again reads differently on the server than the
      // response says on its own, so take the roster's own word for it.
      reload();
    } catch (e) {
      toast.error('Could not claim that seat', { description: e instanceof Error ? e.message : undefined });
    }
  };

  const handleUnclaim = async (player: Player) => {
    try {
      await unclaimPlayer(campaignId, player.id);
      reload();
      void useCampaignStore.getState().loadMembership(campaignId);
      toast.success(`Released ${playerLabel(player)}`);
    } catch (e) {
      toast.error('Could not release that seat', { description: e instanceof Error ? e.message : undefined });
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    try {
      await deletePlayer(confirmDelete.id);
      reload();
      toast.success(`Removed ${playerLabel(confirmDelete)}`);
    } catch (e) {
      toast.error('Could not remove that seat', { description: e instanceof Error ? e.message : undefined });
    } finally {
      setConfirmDelete(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-semibold">Roster</h2>
          <p className="text-sm text-muted-foreground">
            A seat can sit unclaimed until someone takes it.
          </p>
        </div>
        {canAdd ? (
          <div className="flex flex-wrap gap-2">
            {/* An import rewrites seats the caller does not hold, so it takes the right over other
                people's seats too — adding one is a default every member has. */}
            {canImport ? (
              <Button variant="outline" onClick={() => setImporting(true)}>
                <Upload className="h-4 w-4" />
                Import from a sheet
              </Button>
            ) : null}
            <Button onClick={() => setEditing('new')}>
              <Plus className="h-4 w-4" />
              Add a seat
            </Button>
          </div>
        ) : null}
      </div>

      <OwnAutoClaimField campaignId={campaignId} campaign={campaign} membership={membership} />

      {loading ? (
        <output className="flex items-center gap-2 text-sm text-muted-foreground">
          <Spinner className="size-4" />
          Loading the roster...
        </output>
      ) : null}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {players.map((player) => {
          const isOwnSeat = player.id === ownSeatId;
          const character = characterForPlayer(player.id);
          return (
            <Card key={player.id}>
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <CardTitle className="truncate text-base">{playerLabel(player)}</CardTitle>
                    <CardDescription className="truncate">
                      {describeTimeZone(player.timezone, now) ?? 'No timezone set'}
                    </CardDescription>
                  </div>
                  {isOwnSeat ? <Badge>You</Badge> : null}
                  {!isOwnSeat && player.is_claimed ? <Badge variant="secondary">Claimed</Badge> : null}
                  {!player.is_claimed ? <Badge variant="outline">Unclaimed</Badge> : null}
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                {character ? (
                  <Link
                    to={`/campaign/${campaignId}/party/${character.id}`}
                    className="block rounded-md border bg-muted/30 p-2 transition-colors hover:bg-muted"
                  >
                    <p className="truncate text-sm font-medium">{character.name ?? 'Unnamed character'}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {character.summary ?? 'Open the sheet'}
                    </p>
                  </Link>
                ) : (
                  <EmptySeatNote
                    player={player}
                    onSeed={() => setSeeding(player)}
                    onAttach={attachableSeats.includes(player) ? () => setAttachingTo(player) : undefined}
                  />
                )}
                <div className="flex flex-wrap gap-2">
                <Button asChild size="sm" variant="secondary">
                  <Link to={`/campaign/${campaignId}/schedule?player=${player.id}`}>Schedule</Link>
                </Button>
                {canEdit(player) ? (
                  <Button size="sm" variant="ghost" onClick={() => setEditing(player)}>
                    <Pencil className="h-4 w-4" />
                    Edit
                  </Button>
                ) : null}
                {!player.is_claimed && !ownSeatId ? (
                  <Button size="sm" variant="ghost" onClick={() => handleClaim(player)}>
                    <UserCheck className="h-4 w-4" />
                    Claim
                  </Button>
                ) : null}
                {canRelease(player) ? (
                  <Button size="sm" variant="ghost" onClick={() => handleUnclaim(player)}>
                    <UserPlus className="h-4 w-4" />
                    Release
                  </Button>
                ) : null}
                {canDelete(player) ? (
                  <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(player)}>
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                ) : null}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <AttachCharacterDialog
        campaignId={campaignId}
        open={attachingTo !== null}
        seats={[]}
        systemId={system.id}
        systemName={system.name}
        defaultPlayerId={null}
        fixedSeat={attachingTo ?? undefined}
        alreadyAttached={[]}
        onOpenChange={(open) => {
          if (!open) setAttachingTo(null);
        }}
        onAttached={() => {
          setAttachingTo(null);
          reloadParty();
        }}
      />

      <DdbSeedDialog
        campaignId={campaignId}
        campaignName={campaign?.name ?? undefined}
        player={seeding}
        allowedSourceIds={allowedSourceIds}
        onOpenChange={(open) => {
          if (!open) setSeeding(null);
        }}
      />

      <SheetImportDialog
        campaignId={campaignId}
        open={importing}
        onOpenChange={setImporting}
        onImported={reload}
      />

      <PlayerEditorDialog
        campaignId={campaignId}
        player={editing === 'new' ? null : editing}
        open={editing !== null}
        roster={players}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        onSaved={(player) => {
          replacePlayer(player);
          setEditing(null);
          // A new seat may have been claimed on creation (`lib/autoClaim.ts`), which changes the
          // membership row every permission helper on this page reads.
          void useCampaignStore.getState().loadMembership(campaignId);
        }}
      />

      <AlertDialog open={confirmDelete !== null} onOpenChange={(open) => !open && setConfirmDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {confirmDelete ? playerLabel(confirmDelete) : 'this seat'}?</AlertDialogTitle>
            <AlertDialogDescription>
              The seat and its availability go. Any character sitting in it is unseated, not
              deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
