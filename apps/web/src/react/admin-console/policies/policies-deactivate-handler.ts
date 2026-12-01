type PoliciesDeactivateHandler = () => Promise<boolean>;

let activeHandler: PoliciesDeactivateHandler | null = null;

/**
 * Lets the mounted Policies page answer the route's `policiesDeactivateGuard` (the port of
 * `PoliciesComponent.canDeactivate`): the guard runs outside the page, so the page registers how
 * to handle unsaved drawer edits. Returns a function that removes the handler.
 */
export function registerPoliciesDeactivateHandler(handler: PoliciesDeactivateHandler): () => void {
  activeHandler = handler;
  return () => {
    if (activeHandler === handler) {
      activeHandler = null;
    }
  };
}

export function policiesDeactivateHandler(): PoliciesDeactivateHandler | null {
  return activeHandler;
}
