/**
 * Ported from `FlexibleConnectedPositionStrategy` in `@angular/cdk/overlay`, for the configuration
 * every CL overlay uses: `withFlexibleDimensions(false)`, so the pane is always placed at an exact
 * point, optionally with `withPush(true)`. Same position order, fit test, fallback, push and
 * resulting pane styles, so a React overlay lands on the same pixel as its Angular counterpart.
 */

export type HorizontalConnectionPos = "start" | "center" | "end";
export type VerticalConnectionPos = "top" | "center" | "bottom";

export interface ConnectedPosition {
  originX: HorizontalConnectionPos;
  originY: VerticalConnectionPos;
  overlayX: HorizontalConnectionPos;
  overlayY: VerticalConnectionPos;
  offsetX?: number;
  offsetY?: number;
  panelClass?: string | string[];
}

/** An element, or a zero-size point such as a right-click's coordinates. */
export type ConnectedOrigin = Element | { x: number; y: number };

type Point = { x: number; y: number };
type Rect = {
  top: number;
  left: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
};

export type PositionState = {
  /** The position last applied. With `locked`, later updates reuse it. */
  last: ConnectedPosition | null;
  /** The push applied with `last`, reused while locked. */
  pushAmount: Point | null;
  panelClasses: string[];
};

export function createPositionState(): PositionState {
  return { last: null, pushAmount: null, panelClasses: [] };
}

function originRect(origin: ConnectedOrigin): Rect {
  if (origin instanceof Element) {
    const r = origin.getBoundingClientRect();
    return {
      top: r.top,
      left: r.left,
      right: r.right,
      bottom: r.bottom,
      width: r.width,
      height: r.height,
    };
  }
  return { top: origin.y, left: origin.x, right: origin.x, bottom: origin.y, width: 0, height: 0 };
}

/** The CDK's `getRoundedBoundingClientRect`. */
function rounded(rect: DOMRect): Rect {
  return {
    top: Math.floor(rect.top),
    right: Math.floor(rect.right),
    bottom: Math.floor(rect.bottom),
    left: Math.floor(rect.left),
    width: Math.floor(rect.width),
    height: Math.floor(rect.height),
  };
}

function viewportRect(): Rect {
  const width = document.documentElement.clientWidth;
  const height = document.documentElement.clientHeight;
  // The overlay host is fixed, so scroll position doesn't enter into it; the CDK's viewport ruler
  // reports the document scroll, which is 0 for the app's fixed layouts and the stories alike.
  const top = window.scrollY;
  const left = window.scrollX;
  return { top, left, right: left + width, bottom: top + height, width, height };
}

function originPoint(o: Rect, container: Rect, pos: ConnectedPosition, rtl: boolean): Point {
  let x: number;
  if (pos.originX === "center") {
    x = o.left + o.width / 2;
  } else {
    const startX = rtl ? o.right : o.left;
    const endX = rtl ? o.left : o.right;
    x = pos.originX === "start" ? startX : endX;
  }
  if (container.left < 0) {
    x -= container.left;
  }
  let y: number;
  if (pos.originY === "center") {
    y = o.top + o.height / 2;
  } else {
    y = pos.originY === "top" ? o.top : o.bottom;
  }
  if (container.top < 0) {
    y -= container.top;
  }
  return { x, y };
}

function overlayPoint(origin: Point, overlay: Rect, pos: ConnectedPosition, rtl: boolean): Point {
  let startX: number;
  if (pos.overlayX === "center") {
    startX = -overlay.width / 2;
  } else if (pos.overlayX === "start") {
    startX = rtl ? -overlay.width : 0;
  } else {
    startX = rtl ? 0 : -overlay.width;
  }
  let startY: number;
  if (pos.overlayY === "center") {
    startY = -overlay.height / 2;
  } else {
    startY = pos.overlayY === "top" ? 0 : -overlay.height;
  }
  return { x: origin.x + startX, y: origin.y + startY };
}

function subtractOverflows(length: number, ...overflows: number[]) {
  return overflows.reduce((value, overflow) => value - Math.max(overflow, 0), length);
}

function overlayFit(point: Point, raw: DOMRect, viewport: Rect, pos: ConnectedPosition) {
  const overlay = rounded(raw);
  const x = point.x + (pos.offsetX ?? 0);
  const y = point.y + (pos.offsetY ?? 0);
  const visibleWidth = subtractOverflows(overlay.width, 0 - x, x + overlay.width - viewport.width);
  const visibleHeight = subtractOverflows(
    overlay.height,
    0 - y,
    y + overlay.height - viewport.height,
  );
  const visibleArea = visibleWidth * visibleHeight;
  return {
    visibleArea,
    isCompletelyWithinViewport: overlay.width * overlay.height === visibleArea,
  };
}

function pushOnScreen(start: Point, raw: DOMRect, viewport: Rect): Point {
  const overlay = rounded(raw);
  const scroll = { top: window.scrollY, left: window.scrollX };
  const overflowRight = Math.max(start.x + overlay.width - viewport.width, 0);
  const overflowBottom = Math.max(start.y + overlay.height - viewport.height, 0);
  const overflowTop = Math.max(viewport.top - scroll.top - start.y, 0);
  const overflowLeft = Math.max(viewport.left - scroll.left - start.x, 0);
  let pushX = 0;
  let pushY = 0;
  if (overlay.width <= viewport.width) {
    pushX = overflowLeft || -overflowRight;
  } else {
    pushX = start.x < 0 ? viewport.left - scroll.left - start.x : 0;
  }
  if (overlay.height <= viewport.height) {
    pushY = overflowTop || -overflowBottom;
  } else {
    pushY = start.y < 0 ? viewport.top - scroll.top - start.y : 0;
  }
  return { x: pushX, y: pushY };
}

function toClasses(panelClass: string | string[] | undefined): string[] {
  return panelClass == null ? [] : Array.isArray(panelClass) ? panelClass : [panelClass];
}

export type ApplyOptions = {
  origin: ConnectedOrigin;
  /** The `.cdk-overlay-pane`. */
  pane: HTMLElement;
  /** The `.cdk-overlay-connected-position-bounding-box`. */
  boundingBox: HTMLElement;
  /** The `.cdk-overlay-container`, for its offset. */
  container: HTMLElement;
  positions: ConnectedPosition[];
  push: boolean;
  /** `withLockedPosition(true)`: after the first placement, keep that position. */
  locked: boolean;
  rtl: boolean;
  state: PositionState;
};

/** `FlexibleConnectedPositionStrategy.apply()`. Returns the position applied. */
export function applyConnectedPosition(options: ApplyOptions): ConnectedPosition {
  const { origin, pane, boundingBox, container, positions, push, locked, rtl, state } = options;

  if (locked && state.last) {
    place(options, state.last, state.pushAmount != null);
    return state.last;
  }

  // `_resetOverlayElementStyles` / `_resetBoundingBoxStyles`, so the pane measures unconstrained.
  pane.classList.remove(...state.panelClasses);
  state.panelClasses = [];
  Object.assign(pane.style, {
    top: "",
    left: "",
    bottom: "",
    right: "",
    position: "",
    transform: "",
  });
  Object.assign(boundingBox.style, {
    top: "0",
    left: "0",
    right: "0",
    bottom: "0",
    height: "",
    width: "",
    alignItems: "",
    justifyContent: "",
  });

  const viewport = viewportRect();
  const o = originRect(origin);
  const overlay = pane.getBoundingClientRect();
  const containerRect = container.getBoundingClientRect();

  let fallback: { position: ConnectedPosition; visibleArea: number } | undefined;
  for (const pos of positions) {
    const op = originPoint(o, containerRect, pos, rtl);
    const fit = overlayFit(overlayPoint(op, overlay, pos, rtl), overlay, viewport, pos);
    if (fit.isCompletelyWithinViewport) {
      state.pushAmount = null;
      place(options, pos, false);
      return pos;
    }
    if (!fallback || fallback.visibleArea < fit.visibleArea) {
      fallback = { position: pos, visibleArea: fit.visibleArea };
    }
  }

  const chosen = fallback?.position ?? positions[0];
  state.pushAmount = null;
  place(options, chosen, push);
  return chosen;
}

/** `_applyPosition` for an exact (non-flexible) placement. */
function place(options: ApplyOptions, pos: ConnectedPosition, pushed: boolean) {
  const { origin, pane, boundingBox, container, rtl, state } = options;
  const viewport = viewportRect();
  const o = originRect(origin);
  const overlay = pane.getBoundingClientRect();
  const op = originPoint(o, container.getBoundingClientRect(), pos, rtl);

  let point = overlayPoint(op, overlay, pos, rtl);
  if (pushed) {
    // While locked, the CDK reuses the push from the first placement.
    const amount = state.pushAmount ?? pushOnScreen(point, overlay, viewport);
    state.pushAmount = amount;
    point = { x: point.x + amount.x, y: point.y + amount.y };
  }

  const styles: Record<string, string> = { top: "", bottom: "", left: "", right: "" };
  if (pos.overlayY === "bottom") {
    const documentHeight = document.documentElement.clientHeight;
    styles.bottom = `${documentHeight - (point.y + overlay.height)}px`;
  } else {
    styles.top = `${point.y}px`;
  }
  const horizontal = rtl
    ? pos.overlayX === "end"
      ? "left"
      : "right"
    : pos.overlayX === "end"
      ? "right"
      : "left";
  if (horizontal === "right") {
    const documentWidth = document.documentElement.clientWidth;
    styles.right = `${documentWidth - (point.x + overlay.width)}px`;
  } else {
    styles.left = `${point.x}px`;
  }

  let transform = "";
  if (pos.offsetX) {
    transform += `translateX(${pos.offsetX}px) `;
  }
  if (pos.offsetY) {
    transform += `translateY(${pos.offsetY}px)`;
  }
  styles.transform = transform.trim();
  Object.assign(pane.style, styles);

  Object.assign(boundingBox.style, {
    top: "0",
    left: "0",
    bottom: "auto",
    right: "auto",
    maxHeight: "",
    maxWidth: "",
    width: "100%",
    height: "100%",
  });

  const classes = toClasses(pos.panelClass);
  pane.classList.remove(...state.panelClasses);
  pane.classList.add(...classes);
  state.panelClasses = classes;
  state.last = pos;
}
