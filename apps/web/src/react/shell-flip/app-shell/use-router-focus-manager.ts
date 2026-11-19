import { useEffect, useRef } from "react";
import { useLocation } from "react-router";

import { queryForAutofocusDescendents } from "@bitwarden/react-components";

/**
 * Moves focus after a navigation, as `RouterFocusManagerService` does: the first navigation (page
 * load) is skipped so users aren't pushed past the navigation; `state.focusAfterNav === false`
 * leaves focus alone; a string selects the target; otherwise `<main>`. A page with an autofocus
 * element in `<main>` keeps its own focus.
 */
export function useRouterFocusManager(): void {
  const location = useLocation();
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const focusAfterNav = (location.state as { focusAfterNav?: boolean | string } | null)
      ?.focusAfterNav;
    if (focusAfterNav === false) {
      return;
    }
    focusTargetEl(
      typeof focusAfterNav === "string" && focusAfterNav.length > 0 ? focusAfterNav : "main",
    );
  }, [location]);
}

export function focusTargetEl(selector: string): void {
  const targetEl = document.querySelector<HTMLElement>(selector);
  const mainEl = document.querySelector<HTMLElement>("main");

  if (mainEl && queryForAutofocusDescendents(mainEl).length > 0) {
    // Autofocus handles the focus.
    return;
  }
  if (targetEl) {
    targetEl.focus();
  } else {
    // eslint-disable-next-line no-console
    console.warn(`RouterFocusManager: Could not find element with selector "${selector}"`);
  }
}
