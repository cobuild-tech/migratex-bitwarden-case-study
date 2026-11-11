type UnsavedSendEditsHandler = () => Promise<boolean>;

let activeHandler: UnsavedSendEditsHandler | null = null;

/**
 * Lets the React Sends page stand in for `SendComponent.saveUnsavedSendEdits`: React routes are
 * mounted by `ReactRouteHostComponent`, so the guard can't call the method on the routed component.
 * Returns a function that removes the handler.
 */
export function registerUnsavedSendEditsHandler(handler: UnsavedSendEditsHandler): () => void {
  activeHandler = handler;
  return () => {
    if (activeHandler === handler) {
      activeHandler = null;
    }
  };
}

export function unsavedSendEditsHandler(): UnsavedSendEditsHandler | null {
  return activeHandler;
}
