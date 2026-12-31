import { useCallback, useState } from 'react';

const PAGE = 60;

/** The library runs past 900 items, and a card for each one froze the step while it opened. */
export function useGrowingList<T>(items: readonly T[]) {
  const [count, setCount] = useState(PAGE);
  const showMore = useCallback(() => setCount((current) => current + PAGE), []);
  return { shown: items.slice(0, count), remaining: Math.max(0, items.length - count), showMore };
}
