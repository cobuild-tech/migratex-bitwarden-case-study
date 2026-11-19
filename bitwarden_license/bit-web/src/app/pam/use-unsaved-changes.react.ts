import { useEffect, useRef } from "react";

import { registerUnsavedChangesHandler } from "./unsaved-changes-handler";
import type { UnsavedChangesHandler } from "./unsaved-changes-handler";

/** Registers a React page's current dirty-state check with `unsavedChangesDialogGuard`. */
export function useUnsavedChanges(check: UnsavedChangesHandler): void {
  const checkRef = useRef(check);
  checkRef.current = check;

  useEffect(() => registerUnsavedChangesHandler(() => checkRef.current()), []);
}
