import type { SimpleDialogOptions } from "@bitwarden/components";

export type UnsavedChanges = boolean | Partial<SimpleDialogOptions>;
export type UnsavedChangesHandler = () => UnsavedChanges;

let activeHandler: UnsavedChangesHandler | null = null;

/**
 * Lets a React edit page report dirty state to the Angular route guard. React routes are mounted by
 * `ReactRouteHostComponent`, so the guard cannot call a method on the page itself.
 */
export function registerUnsavedChangesHandler(handler: UnsavedChangesHandler): () => void {
  activeHandler = handler;
  return () => {
    if (activeHandler === handler) {
      activeHandler = null;
    }
  };
}

export function unsavedChangesHandler(): UnsavedChangesHandler | null {
  return activeHandler;
}
