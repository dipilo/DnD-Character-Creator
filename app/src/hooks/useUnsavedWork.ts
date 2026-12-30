import { useCallback, useEffect, useId, useLayoutEffect, useRef } from 'react';
import { confirmScope, registerUnsavedWork, type UnsavedPrompt } from '@/store/unsavedWork';

interface UnsavedWorkOptions extends UnsavedPrompt {
  /** A function when the answer lives in a store that can change just before a navigation. */
  dirty: boolean | (() => boolean);
  staysOpenOn?: (pathname: string) => boolean;
  survivesReload?: boolean;
  scope?: string;
}

/** Asks before a navigation, a reload or a guarded close drops the work. */
export function useUnsavedWork(options: UnsavedWorkOptions): void {
  const latest = useRef(options);
  useLayoutEffect(() => {
    latest.current = options;
  });

  const { scope } = options;
  useEffect(() => registerUnsavedWork({
    scope,
    isDirty: () => {
      const { dirty } = latest.current;
      return typeof dirty === 'function' ? dirty() : dirty;
    },
    prompt: () => latest.current,
    staysOpenOn: (pathname) => latest.current.staysOpenOn?.(pathname) ?? false,
    survivesReload: () => latest.current.survivesReload ?? false,
  }), [scope]);
}

/** For a dialog whose form registers under `scope`: closing it asks first. */
export function useGuardedClose(onOpenChange: (open: boolean) => void) {
  const scope = useId();
  const guardedOpenChange = useCallback((open: boolean) => {
    if (open) {
      onOpenChange(true);
      return;
    }
    void confirmScope(scope).then((leave) => {
      if (leave) onOpenChange(false);
    });
  }, [onOpenChange, scope]);
  return { scope, guardedOpenChange };
}

/** Form drafts are plain data, so their JSON says whether anything changed. */
export function isChanged(draft: unknown, saved: unknown): boolean {
  return JSON.stringify(draft) !== JSON.stringify(saved);
}
