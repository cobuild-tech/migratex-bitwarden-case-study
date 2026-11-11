import { useEffect } from "react";

let installed = 0;

function captureAriaDisabledClick(e: MouseEvent) {
  const btn = (e.target as HTMLElement).closest('[aria-disabled="true"][bit-aria-disable="true"]');
  if (btn) {
    e.stopPropagation();
    e.preventDefault();
    return false;
  }
}

/**
 * The React counterpart of `AriaDisableDirective` + `AriaDisabledClickCaptureService`: swallows
 * clicks on `aria-disabled` CL elements. Elements opt in with `bit-aria-disable="true"`. The
 * listener is shared and stays installed while any such element is mounted.
 */
export function useAriaDisabledClickCapture() {
  useEffect(() => {
    if (installed++ === 0) {
      document.addEventListener("click", captureAriaDisabledClick, true);
    }
    return () => {
      if (--installed === 0) {
        document.removeEventListener("click", captureAriaDisabledClick, true);
      }
    };
  }, []);
}
