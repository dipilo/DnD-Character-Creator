import { useCallback, useEffect, useRef, useState } from 'react';
import { useBlocker, type BlockerFunction } from 'react-router-dom';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { confirmNavigation, reloadWouldLoseWork, useUnsavedPromptStore, wouldLoseWork } from '@/store/unsavedWork';

/** Mounted once: the router supports a single active blocker. */
export function UnsavedWorkGuard() {
  const shouldBlock = useCallback<BlockerFunction>(
    ({ currentLocation, nextLocation }) =>
      currentLocation.pathname !== nextLocation.pathname && wouldLoseWork(nextLocation.pathname),
    [],
  );
  const blocker = useBlocker(shouldBlock);
  const asking = useRef(false);

  useEffect(() => {
    if (blocker.state !== 'blocked' || asking.current) return;
    asking.current = true;
    void confirmNavigation(blocker.location.pathname)
      .then((leave) => (leave ? blocker.proceed() : blocker.reset()))
      .finally(() => {
        asking.current = false;
      });
  }, [blocker]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (reloadWouldLoseWork()) event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  return <UnsavedWorkDialog />;
}

function UnsavedWorkDialog() {
  const pending = useUnsavedPromptStore((state) => state.pending);
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (!pending?.save || saving) return;
    setSaving(true);
    try {
      // A refused save says why itself, and the work stays open behind this.
      pending.answer(await pending.save());
    } catch (error) {
      console.error(error);
      pending.answer(false);
    } finally {
      setSaving(false);
    }
  };

  const handleDiscard = () => {
    pending?.discard?.();
    pending?.answer(true);
  };

  return (
    <AlertDialog open={pending !== null} onOpenChange={(open) => !open && !saving && pending?.answer(false)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{pending?.title}</AlertDialogTitle>
          <AlertDialogDescription>{pending?.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button variant="ghost" className="coarse:min-h-11" disabled={saving} onClick={() => pending?.answer(false)}>
            {pending?.cancelLabel ?? 'Keep editing'}
          </Button>
          <Button variant="outline" className="coarse:min-h-11" disabled={saving} onClick={handleDiscard}>
            {pending?.discardLabel ?? 'Close without saving'}
          </Button>
          {pending?.save ? (
            <Button className="coarse:min-h-11" disabled={saving} onClick={() => void handleSave()}>
              {saving ? 'Saving...' : pending.saveLabel ?? 'Save'}
            </Button>
          ) : null}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
