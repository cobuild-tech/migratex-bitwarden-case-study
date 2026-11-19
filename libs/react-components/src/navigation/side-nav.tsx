import {
  createContext,
  CSSProperties,
  HTMLAttributes,
  PointerEvent as ReactPointerEvent,
  ReactNode,
  useCallback,
  useContext,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";

import { Icon } from "../icon/icon";
import { FocusTrap } from "../a11y/focus-trap";
import { cx } from "../shared/cx";
import type { BitwardenIcon } from "../shared/icon";

export const SIDERAIL_WIDTH_REM = 4.5;
export const SIDE_NAV_WIDTH_BOUNDS = Object.freeze({ min: 15, max: 37.5, default: 18.5 });
export const SNAP_TO_CLOSED_THRESHOLD_REM = 4;
export const TENSION_FACTOR = 0.15;
export const ARROW_STEP_REM = 1;

export function resizeHandlePercent(widthRem: number) {
  return Math.round(
    ((widthRem - SIDERAIL_WIDTH_REM) / (SIDE_NAV_WIDTH_BOUNDS.max - SIDERAIL_WIDTH_REM)) * 100,
  );
}
export function resolveDragFromClosed(widthRem: number) {
  if (widthRem < SIDERAIL_WIDTH_REM) return { action: "abort" as const };
  if (widthRem >= SIDE_NAV_WIDTH_BOUNDS.min) return { action: "open" as const, width: widthRem };
  return { action: "preview" as const, width: widthRem };
}
export function resolveDragFromOpen(widthRem: number) {
  if (widthRem < SNAP_TO_CLOSED_THRESHOLD_REM) return { action: "collapse" as const };
  if (widthRem < SIDE_NAV_WIDTH_BOUNDS.min)
    return {
      action: "tension" as const,
      width: SIDE_NAV_WIDTH_BOUNDS.min - (SIDE_NAV_WIDTH_BOUNDS.min - widthRem) * TENSION_FACTOR,
    };
  return { action: "paint" as const, width: widthRem };
}
export function resolveArrowStep(
  key: "ArrowRight" | "ArrowLeft",
  currentWidth: number,
  open: boolean,
) {
  if (!open)
    return key === "ArrowRight" ? { action: "expand" as const } : { action: "noop" as const };
  if (key === "ArrowLeft" && currentWidth <= SIDE_NAV_WIDTH_BOUNDS.min)
    return { action: "collapse" as const };
  return {
    action: "commit" as const,
    width: currentWidth + (key === "ArrowLeft" ? -ARROW_STEP_REM : ARROW_STEP_REM),
  };
}

export type SideNavVersion = "default" | "vfo1";
export type SideNavState = {
  open: boolean;
  setOpen: (open: boolean) => void;
  toggle: () => void;
  widthRem: number;
  setWidthRem: (width: number) => void;
  isPushMode: boolean;
  setPushMode: (push: boolean) => void;
  displayWidthRem: number;
  dragTo: (pointerX: number, navLeft: number) => void;
  endDrag: () => void;
  version: SideNavVersion;
};
const SideNavContext = createContext<SideNavState | null>(null);

export function SideNavProvider({
  children,
  defaultOpen = false,
  defaultWidth = SIDE_NAV_WIDTH_BOUNDS.default,
  version = "default",
  storageKey = "bit-side-nav-width",
}: {
  children: ReactNode;
  defaultOpen?: boolean;
  defaultWidth?: number;
  version?: SideNavVersion;
  storageKey?: string | null;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const clamp = useCallback(
    (width: number) =>
      Math.min(Math.max(width, SIDE_NAV_WIDTH_BOUNDS.min), SIDE_NAV_WIDTH_BOUNDS.max),
    [],
  );
  const [widthRem, setRawWidth] = useState(() => {
    if (!storageKey || typeof window === "undefined") return clamp(defaultWidth);
    const stored = Number(window.localStorage.getItem(storageKey));
    return clamp(Number.isFinite(stored) && stored > 0 ? stored : defaultWidth);
  });
  const savedWidth = useRef(widthRem);
  const [dragDisplayWidth, setDragDisplayWidth] = useState<number | null>(null);
  const [isPushMode, setPushMode] = useState(false);
  const setWidthRem = useCallback(
    (width: number) => {
      const next = clamp(width);
      savedWidth.current = next;
      setRawWidth(next);
      if (storageKey) window.localStorage.setItem(storageKey, String(next));
    },
    [clamp, storageKey],
  );
  const dragTo = useCallback(
    (pointerX: number, navLeft: number) => {
      const rootPx = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const next = (pointerX - navLeft) / rootPx;
      if (!open) {
        const result = resolveDragFromClosed(next);
        if (result.action === "abort") setDragDisplayWidth(null);
        if (result.action === "preview") setDragDisplayWidth(result.width);
        if (result.action === "open") {
          setOpen(true);
          setDragDisplayWidth(null);
          setRawWidth(clamp(result.width));
        }
        return;
      }
      const result = resolveDragFromOpen(next);
      if (result.action === "collapse") {
        setOpen(false);
        setDragDisplayWidth(null);
        setRawWidth(savedWidth.current);
      }
      if (result.action === "tension") setDragDisplayWidth(result.width);
      if (result.action === "paint") {
        setDragDisplayWidth(null);
        setRawWidth(clamp(result.width));
      }
    },
    [clamp, open],
  );
  const endDrag = useCallback(() => {
    if (!open && dragDisplayWidth != null) {
      setOpen(true);
      setRawWidth(savedWidth.current);
    } else if (open && dragDisplayWidth != null) setWidthRem(SIDE_NAV_WIDTH_BOUNDS.min);
    else if (open) setWidthRem(widthRem);
    setDragDisplayWidth(null);
  }, [dragDisplayWidth, open, setWidthRem, widthRem]);
  const displayWidthRem = dragDisplayWidth ?? (open ? widthRem : SIDERAIL_WIDTH_REM);
  const value = useMemo(
    () => ({
      open,
      setOpen,
      toggle: () => setOpen((v) => !v),
      widthRem,
      setWidthRem,
      isPushMode,
      setPushMode,
      displayWidthRem,
      dragTo,
      endDrag,
      version,
    }),
    [open, widthRem, setWidthRem, isPushMode, displayWidthRem, dragTo, endDrag, version],
  );
  return <SideNavContext.Provider value={value}>{children}</SideNavContext.Provider>;
}
export function useSideNav() {
  const state = useContext(SideNavContext);
  if (!state) throw new Error("useSideNav must be used inside SideNavProvider");
  return state;
}

export function SideNav({
  children,
  variant = "primary",
  className,
}: {
  children: ReactNode;
  variant?: "primary" | "secondary";
  className?: string;
}) {
  const state = useSideNav();
  const navId = `bit-side-nav-${useId().replace(/:/g, "")}`;
  const toggleButton = useRef<HTMLButtonElement>(null);
  const isOverlay = !state.isPushMode && state.open;
  const displayWidth = state.displayWidthRem;
  const style = {
    width: `${displayWidth}rem`,
    "--bit-side-nav-width": `${displayWidth}rem`,
  } as CSSProperties;
  const region = (
    <div
      className="tw-relative tw-size-full"
      role={isOverlay ? "dialog" : undefined}
      aria-modal={isOverlay || undefined}
      aria-label={isOverlay ? "Side navigation" : undefined}
      onKeyDown={(event) => {
        if (event.key === "Escape" && state.open) {
          event.stopPropagation();
          state.setOpen(false);
          requestAnimationFrame(() => toggleButton.current?.focus());
        }
      }}
    >
      <nav
        id={navId}
        aria-label="Side navigation"
        data-variant={variant}
        className="tw-flex tw-size-full tw-flex-col tw-bg-bg-nav tw-text-fg-nav"
      >
        <div className="tw-flex tw-shrink-0 tw-items-center tw-justify-end tw-p-3">
          <button
            ref={toggleButton}
            type="button"
            aria-label="Toggle side navigation"
            aria-expanded={state.open}
            aria-controls={navId}
            onClick={state.toggle}
            className="tw-rounded tw-p-2 hover:tw-bg-bg-nav-hover focus-visible:tw-ring-2"
          >
            <Icon name={state.open ? "bwi-collapse-nav" : "bwi-expand-nav"} />
          </button>
        </div>
        {children}
        <div
          role="separator"
          aria-label="Resize side navigation"
          aria-controls={navId}
          aria-orientation="vertical"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={resizeHandlePercent(displayWidth)}
          tabIndex={0}
          onPointerDown={(event: ReactPointerEvent<HTMLDivElement>) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            state.dragTo(
              event.clientX,
              event.currentTarget.closest("bit-side-nav")?.getBoundingClientRect().left ?? 0,
            );
          }}
          onPointerMove={(event) => {
            if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
            state.dragTo(
              event.clientX,
              event.currentTarget.closest("bit-side-nav")?.getBoundingClientRect().left ?? 0,
            );
          }}
          onPointerUp={(event) => {
            if (event.currentTarget.hasPointerCapture(event.pointerId))
              event.currentTarget.releasePointerCapture(event.pointerId);
            state.endDrag();
          }}
          onKeyDown={(event) => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault();
            const result = resolveArrowStep(event.key, state.widthRem, state.open);
            if (result.action === "expand") state.setOpen(true);
            else if (result.action === "collapse") state.setOpen(false);
            else if (result.action === "commit") state.setWidthRem(result.width);
          }}
          className="tw-absolute tw-end-0 tw-top-0 tw-h-full tw-w-1 tw-cursor-ew-resize"
        />
      </nav>
    </div>
  );
  return (
    <bit-side-nav
      data-nav-version={state.version}
      className={cx(
        "tw-block tw-h-full tw-col-start-1 tw-row-start-1",
        isOverlay && "tw-fixed tw-inset-y-0 tw-start-0 tw-z-50 tw-max-w-[90%]",
        className,
      )}
      style={style}
    >
      {isOverlay ? <FocusTrap autoCapture>{region}</FocusTrap> : region}
    </bit-side-nav>
  );
}

export type NavItemProps = {
  text: string;
  icon?: BitwardenIcon;
  href?: string;
  active?: boolean;
  disabled?: boolean;
  start?: ReactNode;
  end?: ReactNode;
  onClick?: () => void;
  ariaExpanded?: boolean;
  ariaControls?: string;
  /** Overrides the accessible name; otherwise the text, which only collapsed navs expose by label. */
  ariaLabel?: string;
  className?: string;
};
export function NavItem({
  text,
  icon,
  href,
  active,
  disabled,
  start,
  end,
  onClick,
  ariaExpanded,
  ariaControls,
  ariaLabel,
  className,
}: NavItemProps) {
  const state = useSideNav();
  const contents = (
    <>
      {start}
      {icon && <Icon name={icon} className="tw-text-xl" />}
      <span className={cx("tw-min-w-0 tw-flex-1 tw-truncate", !state.open && "tw-sr-only")}>
        {text}
      </span>
      {state.open && end}
    </>
  );
  const classes = cx(
    "tw-flex tw-w-full tw-items-center tw-gap-3 tw-rounded-lg tw-p-3 tw-text-start hover:tw-bg-bg-nav-hover focus-visible:tw-ring-2",
    active && "tw-bg-bg-nav-selected",
    className,
  );
  return (
    <bit-nav-item>
      {href && !disabled ? (
        <a
          href={href}
          aria-current={active ? "page" : undefined}
          aria-expanded={ariaExpanded}
          aria-controls={ariaControls}
          title={state.open ? text : undefined}
          aria-label={ariaLabel ?? (!state.open ? text : undefined)}
          className={classes}
          onClick={onClick}
        >
          {contents}
        </a>
      ) : (
        <button
          type="button"
          disabled={disabled}
          aria-expanded={ariaExpanded}
          aria-controls={ariaControls}
          title={state.open ? text : undefined}
          aria-label={ariaLabel ?? (!state.open ? text : undefined)}
          className={classes}
          onClick={onClick}
        >
          {contents}
        </button>
      )}
    </bit-nav-item>
  );
}

export function NavGroup({
  text,
  icon,
  href,
  active,
  ariaLabel,
  children,
  open: openInput,
  defaultOpen = false,
  hideIfEmpty = false,
  disableToggleOnClick = false,
  start,
  end,
}: NavItemProps & {
  children?: ReactNode;
  /**
   * Angular's `[open]` input: each new value opens or closes the group, and the user can still
   * toggle it in between. Leave unset to start from `defaultOpen`.
   */
  open?: boolean;
  defaultOpen?: boolean;
  hideIfEmpty?: boolean;
  disableToggleOnClick?: boolean;
}) {
  const sideNav = useSideNav();
  const [open, setOpen] = useState(openInput ?? defaultOpen);
  const [lastOpenInput, setLastOpenInput] = useState(openInput);
  if (openInput !== lastOpenInput) {
    setLastOpenInput(openInput);
    if (openInput != null) {
      setOpen(openInput);
    }
  }
  if (hideIfEmpty && !children) return null;
  const id = `nav-group-${text.replace(/\W+/g, "-").toLowerCase()}`;
  const chevron = (
    <Icon
      name="bwi-angle-down"
      className={cx("tw-transition-transform", open && "tw-rotate-180")}
    />
  );
  // A row that navigates (a route with toggling disabled) keeps its link even in VFO1, and only
  // its chevron toggles the group, as `disableToggleOnClick` does in Angular.
  const rowNavigates = disableToggleOnClick && href != null;
  const row = (
    <NavItem
      text={text}
      ariaLabel={ariaLabel}
      icon={icon}
      href={rowNavigates || sideNav.version !== "vfo1" ? href : undefined}
      active={active}
      start={start}
      end={
        rowNavigates ? (
          end
        ) : (
          <>
            {end}
            {chevron}
          </>
        )
      }
      ariaExpanded={!rowNavigates && sideNav.version === "vfo1" ? open : undefined}
      ariaControls={!rowNavigates && sideNav.version === "vfo1" ? id : undefined}
      onClick={() => {
        if (!sideNav.open) sideNav.setOpen(true);
        if (!disableToggleOnClick) setOpen(!open);
      }}
    />
  );
  return (
    <bit-nav-group>
      {rowNavigates ? (
        <div className="tw-flex tw-items-center">
          <div className="tw-min-w-0 tw-flex-1">{row}</div>
          {sideNav.open && (
            <button
              type="button"
              aria-label={text}
              aria-expanded={open}
              aria-controls={id}
              className="tw-rounded-lg tw-p-3 hover:tw-bg-bg-nav-hover focus-visible:tw-ring-2"
              onClick={() => setOpen(!open)}
            >
              {chevron}
            </button>
          )}
        </div>
      ) : (
        row
      )}
      <div
        id={id}
        role="group"
        aria-label={`${text} submenu`}
        hidden={!sideNav.open || !open}
        className="tw-flex tw-flex-col tw-gap-0.5 tw-ps-3"
      >
        {children}
      </div>
    </bit-nav-group>
  );
}
export function NavSection({
  label,
  icon,
  children,
}: {
  label: string;
  icon?: BitwardenIcon;
  children: ReactNode;
}) {
  const { open } = useSideNav();
  return (
    <bit-nav-section>
      <div role="group" aria-label={label}>
        <div
          className={cx(
            "tw-flex tw-items-center tw-gap-1 tw-text-xs tw-font-semibold tw-uppercase",
            !open && "tw-sr-only",
          )}
        >
          {icon && <Icon name={icon} />}
          {label}
        </div>
        <div className="tw-flex tw-flex-col tw-gap-0.5">{children}</div>
      </div>
    </bit-nav-section>
  );
}
export function NavDivider() {
  const { open } = useSideNav();
  return open ? (
    <bit-nav-divider>
      <div className="tw-h-px tw-w-full tw-my-2 tw-bg-border-nav-divider" />
    </bit-nav-divider>
  ) : null;
}
export function NavSectionEmpty({
  children,
  onDismiss,
}: {
  children: ReactNode;
  onDismiss?: () => void;
}) {
  const { open } = useSideNav();
  return open ? (
    <bit-nav-section-empty>
      <div className="tw-relative tw-m-2 tw-rounded-lg tw-border tw-p-3">
        {onDismiss && (
          <button
            type="button"
            aria-label="Close"
            onClick={onDismiss}
            className="tw-absolute tw-end-1 tw-top-1"
          >
            <Icon name="bwi-close" />
          </button>
        )}
        <div className={onDismiss ? "tw-pe-6" : undefined}>{children}</div>
      </div>
    </bit-nav-section-empty>
  ) : null;
}
export function NavLogo({
  label,
  href,
  openLogo,
  closedLogo,
  className,
  ...rest
}: HTMLAttributes<HTMLElement> & {
  label: string;
  href: string;
  openLogo: ReactNode;
  closedLogo: ReactNode;
}) {
  const { open } = useSideNav();
  return (
    <bit-nav-logo {...rest} className={cx("tw-contents", className)}>
      <a
        href={href}
        aria-label={label}
        title={label}
        className="tw-relative tw-grow tw-flex tw-p-3 tw-rounded-xl"
      >
        {open ? openLogo : closedLogo}
      </a>
    </bit-nav-logo>
  );
}
