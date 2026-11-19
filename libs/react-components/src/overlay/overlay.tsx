import { ReactNode, Ref, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import {
  applyConnectedPosition,
  ConnectedOrigin,
  ConnectedPosition,
  createPositionState,
} from "./connected-position";

/**
 * The React side of `@angular/cdk/overlay`'s `Overlay.create()` for a connected overlay. It builds
 * the same DOM inside the shared `.cdk-overlay-container`:
 *
 * ```
 * div.cdk-overlay-popover.cdk-overlay-connected-position-bounding-box[popover=manual][dir]
 *   div.cdk-overlay-backdrop                         (with `hasBackdrop`)
 *   div.cdk-overlay-pane                             (React content is portalled here)
 * ```
 *
 * As in CDK 21, the host (shown in the top layer) is also the connected position strategy's
 * bounding box.
 *
 * so CL styles that select on `.cdk-overlay-pane` and position panel classes keep matching, and a
 * React overlay stacks with Angular ones in the same container. Keyboard and outside-click events
 * go to the topmost React overlay, like the CDK's dispatchers do for Angular ones.
 */

let nextPaneId = 0;

/**
 * The overlay container React overlays attach to. A React page can create one before the CDK
 * creates its own, so both can exist. An open CDK modal dialog sets `aria-hidden` on every `body`
 * child except its own container, so the latest container that isn't hidden is the one that holds
 * the open dialog. Attaching there keeps a select or menu opened inside that dialog visible to
 * assistive technology.
 */
export function overlayContainer(): HTMLElement {
  const containers = Array.from(document.body.children).filter(
    (el): el is HTMLElement =>
      el instanceof HTMLElement && el.classList.contains("cdk-overlay-container"),
  );
  const existing =
    containers.filter((el) => el.getAttribute("aria-hidden") !== "true").pop() ?? containers.pop();
  if (existing != null) {
    return existing;
  }
  const container = document.createElement("div");
  container.classList.add("cdk-overlay-container");
  document.body.appendChild(container);
  return container;
}

type AttachedOverlay = {
  pane: HTMLElement;
  onKeydown?: (event: KeyboardEvent) => void;
  onOutsidePointer?: (event: MouseEvent) => void;
};

/** Attached overlays, bottom to top: the CDK's keyboard and outside-click dispatcher stacks. */
const attached: AttachedOverlay[] = [];
let pointerDownTarget: EventTarget | null = null;

function onBodyKeydown(event: KeyboardEvent) {
  for (let i = attached.length - 1; i >= 0; i--) {
    const handler = attached[i].onKeydown;
    if (handler) {
      handler(event);
      return;
    }
  }
}

function onPointerDown(event: PointerEvent) {
  pointerDownTarget = event.composedPath()[0] ?? event.target;
}

function onOutsideClick(event: MouseEvent) {
  const target = event.composedPath()[0] ?? event.target;
  const origin = event.type === "click" && pointerDownTarget ? pointerDownTarget : target;
  pointerDownTarget = null;
  for (const overlay of attached.slice().reverse()) {
    if (overlay.pane.contains(target as Node) || overlay.pane.contains(origin as Node)) {
      break;
    }
    overlay.onOutsidePointer?.(event);
  }
}

function addAttached(overlay: AttachedOverlay) {
  if (attached.length === 0) {
    document.body.addEventListener("keydown", onBodyKeydown);
    document.body.addEventListener("pointerdown", onPointerDown, true);
    for (const type of ["click", "auxclick", "contextmenu"]) {
      document.body.addEventListener(type, onOutsideClick as EventListener, true);
    }
  }
  attached.push(overlay);
}

function removeAttached(overlay: AttachedOverlay) {
  const index = attached.indexOf(overlay);
  if (index >= 0) {
    attached.splice(index, 1);
  }
  if (attached.length === 0) {
    document.body.removeEventListener("keydown", onBodyKeydown);
    document.body.removeEventListener("pointerdown", onPointerDown, true);
    for (const type of ["click", "auxclick", "contextmenu"]) {
      document.body.removeEventListener(type, onOutsideClick as EventListener, true);
    }
  }
}

export type OverlayHandle = {
  /** `OverlayRef.updatePosition()`. */
  updatePosition: () => void;
  /** The `.cdk-overlay-pane`. */
  pane: HTMLElement;
};

export type ConnectedOverlayProps = {
  /**
   * What the overlay attaches to. `null` renders nothing. A function is read each time the
   * overlay positions, for an origin that only exists once the overlay attaches (the spotlight).
   */
  origin: ConnectedOrigin | (() => ConnectedOrigin | null) | null;
  positions: ConnectedPosition[];
  /** `withPush(true)`. */
  push?: boolean;
  /** `withLockedPosition(true)`. */
  locked?: boolean;
  /** Classes on the pane, as `OverlayConfig.panelClass`. */
  panelClass?: string;
  hasBackdrop?: boolean;
  backdropClass?: string[];
  /** `OverlayConfig.width`/`height`, in px. */
  width?: number;
  height?: number;
  onBackdropClick?: (event: MouseEvent) => void;
  /** `OverlayRef.keydownEvents()`: keydowns while this is the topmost overlay listening for them. */
  onKeydown?: (event: KeyboardEvent) => void;
  /** `OverlayRef.outsidePointerEvents()`. */
  onOutsidePointer?: (event: MouseEvent) => void;
  ref?: Ref<OverlayHandle>;
  children?: ReactNode;
};

export type OverlayDom = {
  host: HTMLElement;
  boundingBox: HTMLElement;
  pane: HTMLElement;
};

/** Focus inside an overlay host when its attach effect cleaned up; restored if it re-attaches. */
const focusedBeforeDetach = new WeakMap<HTMLElement, HTMLElement>();

export function createOverlayDom(): OverlayDom {
  const host = document.createElement("div");
  const pane = document.createElement("div");
  pane.id = `cdk-overlay-${nextPaneId++}`;
  pane.classList.add("cdk-overlay-pane");
  host.appendChild(pane);
  if ("showPopover" in document.body) {
    host.setAttribute("popover", "manual");
    host.classList.add("cdk-overlay-popover");
  }
  // The connected position strategy adopts the host as its bounding box when it attaches.
  host.classList.add("cdk-overlay-connected-position-bounding-box");
  return { host, boundingBox: host, pane };
}

/** A CDK-style connected overlay whose children render in the overlay pane. */
export function ConnectedOverlay(props: ConnectedOverlayProps) {
  return props.origin == null ? null : <AttachedConnectedOverlay {...props} />;
}

function AttachedConnectedOverlay({
  origin,
  positions,
  push = false,
  locked = false,
  panelClass,
  hasBackdrop = false,
  backdropClass = [],
  width,
  height,
  onBackdropClick,
  onKeydown,
  onOutsidePointer,
  ref,
  children,
}: ConnectedOverlayProps) {
  const [dom] = useState(createOverlayDom);
  const [state] = useState(createPositionState);
  const latest = useRef({
    origin,
    positions,
    push,
    locked,
    onKeydown,
    onOutsidePointer,
    onBackdropClick,
  });
  useLayoutEffect(() => {
    latest.current = {
      origin,
      positions,
      push,
      locked,
      onKeydown,
      onOutsidePointer,
      onBackdropClick,
    };
  });

  const updatePosition = () => {
    const { origin: originOrGetter, positions: p, push: pu, locked: l } = latest.current;
    const o = typeof originOrGetter === "function" ? originOrGetter() : originOrGetter;
    if (o == null || !dom.host.isConnected) {
      return;
    }
    const rtl = (dom.host.getAttribute("dir") ?? "ltr") === "rtl";
    applyConnectedPosition({
      origin: o,
      pane: dom.pane,
      boundingBox: dom.boundingBox,
      container: dom.host.parentElement ?? document.body,
      positions: p,
      push: pu,
      locked: l,
      rtl,
      state,
    });
  };

  useImperativeHandle(ref, () => ({ updatePosition, pane: dom.pane }));

  // A new origin (a context menu moved to another click) repositions an attached overlay.
  const firstOrigin = useRef(origin);
  useLayoutEffect(() => {
    if (origin !== firstOrigin.current) {
      firstOrigin.current = origin;
      updatePosition();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [origin]);

  useLayoutEffect(() => {
    const { host, pane } = dom;
    const container = overlayContainer();
    host.setAttribute("dir", document.documentElement.dir === "rtl" ? "rtl" : "ltr");
    if (panelClass) {
      pane.classList.add(...panelClass.split(" ").filter(Boolean));
    }
    if (width != null) {
      pane.style.setProperty("width", `${width}px`);
    }
    if (height != null) {
      pane.style.setProperty("height", `${height}px`);
    }

    let backdrop: HTMLElement | null = null;
    let frame = 0;
    if (hasBackdrop) {
      backdrop = document.createElement("div");
      backdrop.classList.add("cdk-overlay-backdrop", ...backdropClass);
      backdrop.addEventListener("click", (event) => latest.current.onBackdropClick?.(event));
      host.prepend(backdrop);
      frame = requestAnimationFrame(() => backdrop?.classList.add("cdk-overlay-backdrop-showing"));
    }

    container.appendChild(host);
    // React re-runs this effect on the same host when it hides and re-shows the subtree (a
    // suspended child, for example). Detaching the host blurred whatever was focused inside it,
    // such as a menu's first item, so give focus back on re-attach.
    const refocus = focusedBeforeDetach.get(host);
    focusedBeforeDetach.delete(host);
    if (refocus != null && host.contains(refocus) && document.activeElement !== refocus) {
      refocus.focus();
    }
    try {
      (host as HTMLElement & { showPopover?: () => void }).showPopover?.();
    } catch {
      // Not supported, or already showing.
    }

    const entry: AttachedOverlay = {
      pane,
      // Only overlays that listen take part, as with `keydownEvents()` observers.
      onKeydown: onKeydown ? (event) => latest.current.onKeydown?.(event) : undefined,
      onOutsidePointer: (event) => latest.current.onOutsidePointer?.(event),
    };
    addAttached(entry);
    updatePosition();

    // `scrollStrategies.reposition()` and the strategy's viewport-resize subscription.
    const reposition = () => updatePosition();
    window.addEventListener("scroll", reposition, true);
    window.addEventListener("resize", reposition);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", reposition, true);
      window.removeEventListener("resize", reposition);
      removeAttached(entry);
      backdrop?.remove();
      const active = document.activeElement;
      if (active instanceof HTMLElement && host.contains(active)) {
        focusedBeforeDetach.set(host, active);
      }
      host.remove();
    };
    // Created once per attachment, like `OverlayRef`; later prop changes are read from `latest`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return createPortal(children, dom.pane);
}
