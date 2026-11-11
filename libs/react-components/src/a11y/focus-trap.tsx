import { cloneElement, ReactElement, Ref, useEffect, useState } from "react";

import { useMergeRefs } from "../shared/merge-refs";

const TABBABLE = [
  "a[href]",
  "area[href]",
  "button",
  "input",
  "select",
  "textarea",
  "iframe",
  "audio[controls]",
  "video[controls]",
  "[contenteditable]:not([contenteditable='false'])",
  "[tabindex]",
].join(",");

function isTabbable(el: Element): el is HTMLElement {
  if (!(el instanceof HTMLElement)) {
    return false;
  }
  if (el.matches(":disabled") || el.hidden || el.closest("[inert]")) {
    return false;
  }
  const tabIndex = el.getAttribute("tabindex");
  if (tabIndex != null && Number(tabIndex) < 0) {
    return false;
  }
  if (el.classList.contains("cdk-focus-trap-anchor")) {
    return false;
  }
  if (el.matches("input[type='hidden']")) {
    return false;
  }
  // `InteractivityChecker.isVisible`: rendered with a box. jsdom has no layout, so skip it there.
  const style = getComputedStyle(el);
  if (style.visibility === "hidden" || style.display === "none") {
    return false;
  }
  return true;
}

function tabbables(root: HTMLElement): HTMLElement[] {
  const all = [root, ...Array.from(root.querySelectorAll(TABBABLE))];
  return all.filter((el): el is HTMLElement => el.matches(TABBABLE) && isTabbable(el));
}

function focusInitial(root: HTMLElement): boolean {
  const initial = root.querySelector<HTMLElement>("[cdkFocusInitial], [cdkfocusinitial]");
  if (initial) {
    initial.focus();
    return true;
  }
  const first = tabbables(root)[0];
  first?.focus();
  return first != null;
}

export type FocusTrapProps = {
  /** Disables the boundary tab stops while keeping the child mounted. */
  active?: boolean;
  /** `cdkTrapFocusAutoCapture`: focus into the region on mount, restore focus on unmount. */
  autoCapture?: boolean;
  children: ReactElement<{ ref?: Ref<HTMLElement> }>;
};

/**
 * `cdkTrapFocus`: keeps Tab focus inside the child with the CDK's two hidden anchors around it,
 * which send focus back to the other end of the region.
 */
export function FocusTrap({ active = true, autoCapture = false, children }: FocusTrapProps) {
  const [region, setRegion] = useState<HTMLElement | null>(null);
  const regionRef = useMergeRefs(children.props.ref, setRegion);

  useEffect(() => {
    if (!active || !autoCapture || !region) {
      return;
    }
    const previous = document.activeElement as HTMLElement | null;
    // `focusInitialElementWhenReady` waits a render, so content mounted alongside is found.
    const frame = requestAnimationFrame(() => {
      focusInitial(region);
    });
    return () => {
      cancelAnimationFrame(frame);
      if (previous && typeof previous.focus === "function") {
        previous.focus();
      }
    };
  }, [active, autoCapture, region]);

  const toBoundary = (bound: "start" | "end") => {
    const root = region;
    if (!root) {
      return;
    }
    const list = tabbables(root);
    const target = bound === "start" ? list[0] : list[list.length - 1];
    target?.focus();
  };

  const anchor = (bound: "start" | "end") => (
    <div
      tabIndex={active ? 0 : -1}
      className="cdk-visually-hidden cdk-focus-trap-anchor"
      aria-hidden="true"
      // The start anchor wraps to the end of the region, the end anchor to the start.
      onFocus={() => toBoundary(bound === "start" ? "end" : "start")}
    />
  );

  return (
    <>
      {anchor("start")}
      {cloneElement(children, { ref: regionRef })}
      {anchor("end")}
    </>
  );
}
