import type { SinkAccount, TrackerAccount } from '@t2tm/core';
import { useState } from 'react';

/**
 * The open edit form's copy of an account, `null` while closed. Storage changes
 * do not touch it, so a late write can never move the caret or undo typing.
 */
export function useDraft<A extends TrackerAccount | SinkAccount, R>(
  account: A,
  persist: (next: A) => Promise<R>,
) {
  const [draft, setDraft] = useState<A | null>(null);
  // Only what the form edits: the background may have changed the rest since Edit.
  const commit = ({ label, settings, defaults }: A) =>
    persist({ ...account, label, settings, defaults });
  return { draft, setDraft, commit };
}
