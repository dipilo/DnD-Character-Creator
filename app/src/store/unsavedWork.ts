import { create } from 'zustand';

export interface UnsavedPrompt {
  title: string;
  description: string;
  /** Left out when there is nothing valid to save yet. Answering false keeps the work open. */
  save?: () => boolean | Promise<boolean>;
  saveLabel?: string;
  discard?: () => void;
  discardLabel?: string;
  cancelLabel?: string;
}

export interface UnsavedWork {
  isDirty: () => boolean;
  prompt: () => UnsavedPrompt;
  /** Destinations that keep the work on screen, such as another builder step. */
  staysOpenOn?: (pathname: string) => boolean;
  /** Already on this device, so a reload loses nothing. */
  survivesReload?: () => boolean;
  /** The dialog or tab strip that closes this work without a navigation. */
  scope?: string;
}

interface PendingPrompt extends UnsavedPrompt {
  answer: (leave: boolean) => void;
}

export const useUnsavedPromptStore = create<{ pending: PendingPrompt | null }>()(() => ({ pending: null }));

const registered = new Set<UnsavedWork>();

export function registerUnsavedWork(work: UnsavedWork): () => void {
  registered.add(work);
  return () => {
    registered.delete(work);
  };
}

/** Resolves true once it is safe to leave: saved, discarded, or nothing to ask about. */
export function askAboutUnsavedWork(prompt: UnsavedPrompt): Promise<boolean> {
  if (useUnsavedPromptStore.getState().pending) return Promise.resolve(false);
  return new Promise((resolve) => {
    useUnsavedPromptStore.setState({
      pending: {
        ...prompt,
        answer: (leave) => {
          useUnsavedPromptStore.setState({ pending: null });
          resolve(leave);
        },
      },
    });
  });
}

const dirtyWork = (matches: (work: UnsavedWork) => boolean) =>
  [...registered].filter((work) => matches(work) && work.isDirty());

async function settle(works: UnsavedWork[]): Promise<boolean> {
  for (const work of works) {
    if (!(await askAboutUnsavedWork(work.prompt()))) return false;
  }
  return true;
}

const leftBehindBy = (pathname: string) => (work: UnsavedWork) => !work.staysOpenOn?.(pathname);

export const wouldLoseWork = (pathname: string) => dirtyWork(leftBehindBy(pathname)).length > 0;
export const confirmNavigation = (pathname: string) => settle(dirtyWork(leftBehindBy(pathname)));
export const confirmScope = (scope: string) => settle(dirtyWork((work) => work.scope === scope));
export const reloadWouldLoseWork = () => dirtyWork((work) => !work.survivesReload?.()).length > 0;
