import { useEffect, useState } from 'react';
import type { WxtStorageItem } from '#imports';

export function useStorage<T>(item: WxtStorageItem<T, any>): [T | undefined, (v: T) => Promise<void>] {
  const [value, setValue] = useState<T>();
  useEffect(() => {
    let alive = true;
    item.getValue().then((v) => { if (alive) setValue(v); });
    const unwatch = item.watch((v) => setValue(v as T));
    return () => { alive = false; unwatch(); };
  }, [item]);
  return [value, (v: T) => item.setValue(v)];
}
