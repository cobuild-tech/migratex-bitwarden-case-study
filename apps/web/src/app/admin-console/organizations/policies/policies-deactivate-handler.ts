type PoliciesDeactivateHandler = () => Promise<boolean>;

let activeHandler: PoliciesDeactivateHandler | null = null;

/**
 * Lets the React Policies page stand in for `PoliciesComponent.canDeactivate`: React routes are
 * mounted by `ReactRouteHostComponent`, so the guard can't call the method on the routed component.
 * Returns a function that removes the handler.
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
