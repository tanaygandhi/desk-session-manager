import { useState } from "react";

/**
 * Guards a dialog's close against losing unsaved edits. Call `markSnapshot`
 * with the freshly-opened draft, then route every way the dialog can close
 * (Cancel button, overlay click, Escape) through a check against `isDirty` --
 * only actually close when it isn't dirty, or once the discard is confirmed.
 */
export function useDiscardConfirm<T>() {
  const [snapshot, setSnapshot] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const markSnapshot = (value: T) => setSnapshot(JSON.stringify(value));
  const isDirty = (value: T) => snapshot !== null && JSON.stringify(value) !== snapshot;

  return { markSnapshot, isDirty, confirmOpen, setConfirmOpen };
}
