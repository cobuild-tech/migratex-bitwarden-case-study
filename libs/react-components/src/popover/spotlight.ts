import { applyConnectedPosition, createPositionState } from "../overlay/connected-position";
import { createOverlayDom, overlayContainer } from "../overlay/overlay";

/** What the spotlight needs from a popover: a way to close it when another takes over. */
export type SpotlightPopover = { close: () => void };

const PADDING = 8;

/**
 * Ported from `SpotlightService`. One spotlight at a time: a ring around the target with a
 * 9999px box-shadow dimming the rest of the page, plus a backdrop that blocks clicks. Moving to a
 * new target swaps the ring without hiding it in between, so there is no flicker.
 */
class Spotlight {
  private borderElement: HTMLElement | null = null;
  private currentTarget: HTMLElement | null = null;
  private overlay: {
    host: HTMLElement;
    pane: HTMLElement;
    dispose: () => void;
    update: () => void;
  } | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private hideTimeout: number | null = null;
  private activePopover: SpotlightPopover | null = null;
  private frameHandle: number | null = null;
  private lastTargetRect: DOMRect | null = null;
  private readonly movedListeners = new Set<() => void>();

  /** `moved$`: calls `listener` after the ring follows its target. Returns the unsubscribe. */
  onMoved(listener: () => void): () => void {
    this.movedListeners.add(listener);
    return () => this.movedListeners.delete(listener);
  }

  private border(): HTMLElement {
    if (!this.borderElement) {
      const el = document.createElement("div");
      el.style.cssText = `
      box-shadow: 0 0 0 9999px var(--color-bg-overlay);
      width: 100%;
      height: 100%;
      pointer-events: none;
      display: none;
    `;
      el.setAttribute("data-spotlight-border", "true");
      document.body.appendChild(el);
      this.borderElement = el;
    }
    return this.borderElement;
  }

  /** A `data-spotlight-host` redirects the ring to its `[data-spotlight-target]` descendant. */
  showSpotlight(target: HTMLElement): void {
    const hostTarget = target.hasAttribute("data-spotlight-host")
      ? target.querySelector<HTMLElement>("[data-spotlight-target]")
      : null;
    const resolved = hostTarget ?? target;

    if (this.hideTimeout !== null) {
      clearTimeout(this.hideTimeout);
      this.hideTimeout = null;
    }
    if (this.currentTarget === resolved) {
      return;
    }
    this.currentTarget = resolved;
    if (typeof resolved.scrollIntoView === "function") {
      resolved.scrollIntoView({ block: "center", inline: "nearest" });
    }
    this.disposeBorderOverlay();
    this.createBorderOverlay(resolved);
  }

  /** Resizes and repositions the ring to the target's current layout. */
  refresh(): void {
    if (!this.currentTarget || !this.overlay) {
      return;
    }
    this.lastTargetRect = this.currentTarget.getBoundingClientRect();
    this.overlay.pane.style.width = `${this.currentTarget.offsetWidth + PADDING * 2}px`;
    this.overlay.pane.style.height = `${this.currentTarget.offsetHeight + PADDING * 2}px`;
    this.overlay.update();
    this.movedListeners.forEach((listener) => listener());
  }

  /** The active spotlight's pane; popovers attach to its outer edge. */
  get overlayElement(): HTMLElement | null {
    return this.overlay?.pane ?? null;
  }

  /** Makes `popover` the active spotlight popover, closing any other. */
  register(popover: SpotlightPopover): void {
    if (this.activePopover && this.activePopover !== popover) {
      this.activePopover.close();
    }
    this.activePopover = popover;
  }

  unregister(popover: SpotlightPopover): void {
    if (this.activePopover === popover) {
      this.activePopover = null;
    }
  }

  /** Hides after a short delay, so moving between targets doesn't flicker. */
  hideSpotlight(): void {
    this.hideTimeout = window.setTimeout(() => {
      this.disposeBorderOverlay();
      this.currentTarget = null;
      this.hideTimeout = null;
    }, 100);
  }

  private createBorderOverlay(target: HTMLElement): void {
    const border = this.border();
    const borderRadius = parseFloat(window.getComputedStyle(target).borderRadius);
    border.style.borderRadius = `${borderRadius + PADDING}px`;
    border.style.border = "2px solid var(--color-border-accent-primary)";

    const dom = createOverlayDom();
    const state = createPositionState();
    const container = overlayContainer();
    dom.pane.style.width = `${target.offsetWidth + PADDING * 2}px`;
    dom.pane.style.height = `${target.offsetHeight + PADDING * 2}px`;

    // Blocks clicks in the top layer, above any earlier overlay such as a dialog.
    const backdrop = document.createElement("div");
    backdrop.classList.add("cdk-overlay-backdrop", "bit-spotlight-backdrop");
    dom.host.prepend(backdrop);
    const frame = requestAnimationFrame(() =>
      backdrop.classList.add("cdk-overlay-backdrop-showing"),
    );

    border.style.display = "block";
    dom.pane.appendChild(border);
    dom.host.setAttribute("dir", document.documentElement.dir === "rtl" ? "rtl" : "ltr");
    container.appendChild(dom.host);
    try {
      (dom.host as HTMLElement & { showPopover?: () => void }).showPopover?.();
    } catch {
      // Not supported.
    }

    const update = () =>
      applyConnectedPosition({
        origin: target,
        pane: dom.pane,
        boundingBox: dom.boundingBox,
        container,
        positions: [
          {
            originX: "start",
            originY: "top",
            overlayX: "start",
            overlayY: "top",
            offsetX: -PADDING,
            offsetY: -PADDING,
          },
        ],
        push: false,
        locked: false,
        rtl: dom.host.getAttribute("dir") === "rtl",
        state,
      });
    update();

    const onScroll = () => update();
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);

    this.overlay = {
      host: dom.host,
      pane: dom.pane,
      update,
      dispose: () => {
        cancelAnimationFrame(frame);
        window.removeEventListener("scroll", onScroll, true);
        window.removeEventListener("resize", onScroll);
        // The CDK's DomPortal moves the border back to `document.body`.
        document.body.appendChild(border);
        dom.host.remove();
      },
    };

    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => this.refresh());
      this.resizeObserver.observe(target);
    }
    this.lastTargetRect = target.getBoundingClientRect();
    this.watchTargetRect();
  }

  /** Layout shifts move the target without resizing it, so its rect is checked every frame. */
  private watchTargetRect(): void {
    this.frameHandle = requestAnimationFrame(() => {
      const rect = this.currentTarget?.getBoundingClientRect();
      const last = this.lastTargetRect;
      if (
        rect &&
        last &&
        (rect.left !== last.left ||
          rect.top !== last.top ||
          rect.width !== last.width ||
          rect.height !== last.height)
      ) {
        this.refresh();
      }
      this.watchTargetRect();
    });
  }

  private disposeBorderOverlay(): void {
    if (this.frameHandle !== null) {
      cancelAnimationFrame(this.frameHandle);
      this.frameHandle = null;
    }
    this.lastTargetRect = null;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.overlay?.dispose();
    this.overlay = null;
    if (this.borderElement) {
      this.borderElement.style.display = "none";
    }
  }
}

/** The app-wide spotlight, like the root-provided `SpotlightService`. */
export const spotlight = new Spotlight();
