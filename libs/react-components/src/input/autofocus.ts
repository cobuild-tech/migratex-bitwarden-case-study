import { RefObject, useEffect, useRef } from "react";

import { Utils } from "@bitwarden/common/platform/misc/utils";

/** `queryForAutofocusDescendents`: the selectors must match what `useAutofocus` renders. */
export function queryForAutofocusDescendents(el: Document | Element) {
  return el.querySelectorAll("[appAutofocus], [bitAutofocus]");
}

/**
 * The React counterpart of `[bitAutofocus]`/`[appAutofocus]`: focuses the element once, after
 * it renders, unless on a mobile browser. Like the directive, it keeps trying on later renders
 * until the element is focused and the document has focus (Safari's extension popover moves
 * focus after load). Put `bitAutofocus=""` on the element too, so `queryForAutofocusDescendents`
 * finds it.
 */
export function useAutofocus<T extends HTMLElement>(
  ref: RefObject<T | { getFocusTarget(): HTMLElement | undefined | null } | null>,
  enabled: boolean | undefined = true,
) {
  const focused = useRef(false);

  useEffect(() => {
    if (focused.current || !enabled || Utils.isMobileBrowser) {
      return;
    }
    const current = ref.current;
    const el =
      current != null && "getFocusTarget" in current
        ? current.getFocusTarget()
        : (current as HTMLElement | null);
    if (el == null) {
      return;
    }
    if (document.activeElement !== el) {
      el.focus();
    }
    focused.current = el === document.activeElement && document.hasFocus();
  });
}
