import { useState } from 'react';
import { toast } from 'sonner';
import { isChanged, useGuardedClose, useUnsavedWork } from '@/hooks/useUnsavedWork';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { PermissionToggles } from '@/components/schedule/PermissionToggles';
import {
  createInvite,
  parsePermissionBlob,
  updateInvite,
  type CampaignPermissions,
  type Invite,
  type InviteWritePayload,
} from '@/lib/api';

interface InviteSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  campaignId: number;
  /** The invite being edited, or null to create a new one. */
  invite: Invite | null;
  /** The campaign's `default_invite_permissions`, which a new link starts from. */
  campaignInviteDefaults: string | null;
  onSaved: (invite: Invite) => void;
}

/** Expiry is offered as a span rather than a date: nobody picks "2026-09-12T14:03Z" by hand. */
const EXPIRY_OPTIONS: ReadonlyArray<{ value: string; label: string; hours: number | null }> = [
  { value: 'never', label: 'Never expires', hours: null },
  { value: '1h', label: 'In 1 hour', hours: 1 },
  { value: '24h', label: 'In 24 hours', hours: 24 },
  { value: '7d', label: 'In 7 days', hours: 24 * 7 },
  { value: '30d', label: 'In 30 days', hours: 24 * 30 },
];

const USE_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: '1', label: 'One person' },
  { value: '5', label: 'Up to 5 people' },
  { value: '10', label: 'Up to 10 people' },
  { value: '0', label: 'No limit' },
];

function expiryFromChoice(choice: string): string | null {
  const option = EXPIRY_OPTIONS.find((entry) => entry.value === choice);
  if (!option?.hours) return null;
  return new Date(Date.now() + option.hours * 60 * 60 * 1000).toISOString();
}

/** Remounted by `key` rather than seeded from an effect, as `PlayerEditorDialog` is. */
function InviteForm({ campaignId, invite, campaignInviteDefaults, scope, onSaved, onClose }: Readonly<Omit<InviteSettingsDialogProps, 'open' | 'onOpenChange'> & { scope: string; onClose: (guarded: boolean) => void }>) {
  const [maxUses, setMaxUses] = useState(String(invite?.max_uses ?? 1));
  // An existing invite's expiry is a timestamp, not one of the spans, so editing defaults to
  // leaving it alone unless a new span is chosen.
  const [expiry, setExpiry] = useState(invite ? 'keep' : 'never');
  // A new link starts from the campaign's default for invites — the server applies the same thing
  // when nothing is sent, so showing it here is the truth rather than a guess.
  const [permissions, setPermissions] = useState<CampaignPermissions>(() =>
    parsePermissionBlob(invite ? invite.permissions : campaignInviteDefaults),
  );
  const [busy, setBusy] = useState(false);

  const currentExpiry = invite?.expires_at ? new Date(invite.expires_at).toLocaleString() : 'never';

  const [initial] = useState({ maxUses, expiry, permissions });

  const submit = async (): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    const payload: InviteWritePayload = { max_uses: Number.parseInt(maxUses, 10), permissions };
    if (expiry !== 'keep') payload.expires_at = expiryFromChoice(expiry);
    try {
      const saved = invite ? await updateInvite(invite.id, payload) : await createInvite(campaignId, payload);
      onSaved(saved);
      onClose(false);
      toast.success(invite ? 'Invite updated' : 'Invite link created');
      return true;
    } catch (e) {
      toast.error(invite ? 'Could not update that invite' : 'Could not create an invite', {
        description: e instanceof Error ? e.message : undefined,
      });
      return false;
    } finally {
      setBusy(false);
    }
  };

  useUnsavedWork({
    scope,
    dirty: isChanged({ maxUses, expiry, permissions }, initial),
    title: invite ? 'Save this invite?' : 'Create this invite link?',
    description: 'Your changes have not been saved.',
    save: submit,
    saveLabel: invite ? 'Save' : 'Create link',
  });

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor="invite-max-uses">How many people can use it</Label>
        <Select value={maxUses} onValueChange={setMaxUses}>
          <SelectTrigger id="invite-max-uses" className="h-11 w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {USE_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {invite ? (
          <p className="text-xs text-muted-foreground">Used {invite.used_count} time(s) so far.</p>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="invite-expiry">Expires</Label>
        <Select value={expiry} onValueChange={setExpiry}>
          <SelectTrigger id="invite-expiry" className="h-11 w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {invite ? <SelectItem value="keep">Leave as it is ({currentExpiry})</SelectItem> : null}
            {EXPIRY_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-3">
        <div>
          <p className="text-sm font-medium">Whoever joins on this link gets</p>
          <p className="text-xs text-muted-foreground">
            Overrides the campaign&apos;s default for invited members.
          </p>
        </div>
        <PermissionToggles idPrefix="invite-permission" value={permissions} onChange={setPermissions} />
      </div>

      <DialogFooter>
        <Button type="button" variant="ghost" className="min-h-11" onClick={() => onClose(true)}>
          Cancel
        </Button>
        <Button type="submit" className="min-h-11" disabled={busy}>
          {invite ? 'Save' : 'Create link'}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function InviteSettingsDialog({ open, onOpenChange, campaignId, invite, campaignInviteDefaults, onSaved }: Readonly<InviteSettingsDialogProps>) {
  const { scope, guardedOpenChange } = useGuardedClose(onOpenChange);
  return (
    <Dialog open={open} onOpenChange={guardedOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{invite ? 'Invite settings' : 'New invite link'}</DialogTitle>
          <DialogDescription>
            Anyone who opens the link joins this campaign, once they have an account.
          </DialogDescription>
        </DialogHeader>
        <InviteForm
          key={invite?.id ?? 'new'}
          campaignId={campaignId}
          invite={invite}
          campaignInviteDefaults={campaignInviteDefaults}
          onSaved={onSaved}
          scope={scope}
          onClose={(guarded) => (guarded ? guardedOpenChange : onOpenChange)(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
