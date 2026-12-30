import { useEffect, useState } from 'react';
import type { WxtStorageItem } from '#imports';

/** The item's value, `undefined` until first read, kept current by `watch`. */
export function useStorage<T>(
  item: WxtStorageItem<T, Record<string, unknown>>,
): [T | undefined, (value: T) => Promise<void>] {
  const [value, setValue] = useState<T>();
  useEffect(() => {
    let stale = false;
    const unwatch = item.watch((next) => {
      stale = true;
      setValue(() => next);
    });
    void item.getValue().then((first) => {
      // A change seen while reading is newer than what was read.
      if (!stale) setValue(() => first);
    });
    return () => {
      stale = true;
      unwatch();
    };
  }, [item]);
  return [value, (next) => item.setValue(next)];
}
