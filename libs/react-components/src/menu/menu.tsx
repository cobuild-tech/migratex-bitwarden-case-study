import {
  AnchorHTMLAttributes,
  ButtonHTMLAttributes,
  cloneElement,
  createContext,
  createElement,
  MouseEvent as ReactMouseEvent,
  ReactElement,
  ReactNode,
  Ref,
  useContext,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { FocusTrap } from "../a11y/focus-trap";
import { ConnectedPosition } from "../overlay/connected-position";
import { ConnectedOverlay, OverlayHandle } from "../overlay/overlay";
import { cx } from "../shared/cx";
import "../shared/host-elements";
import { useMergeRefs } from "../shared/merge-refs";
import { TooltipSuppressedContext } from "../tooltip/tooltip";

const TRIGGER_GAP_PX = 4;

export type MenuPositionIdentifier = "below-start" | "below-end" | "above-start" | "above-end";

export interface DefaultMenuPosition extends ConnectedPosition {
  id: MenuPositionIdentifier;
}

/** Order matters: the first position that fits within the viewport wins. */
export const defaultMenuPositions: DefaultMenuPosition[] = [
  {
    id: "below-start",
    offsetY: TRIGGER_GAP_PX,
    originX: "start",
    originY: "bottom",
    overlayX: "start",
    overlayY: "top",
  },
  {
    id: "below-end",
    offsetY: TRIGGER_GAP_PX,
    originX: "end",
    originY: "bottom",
    overlayX: "end",
    overlayY: "top",
  },
  {
    id: "above-start",
    offsetY: -TRIGGER_GAP_PX,
    originX: "start",
    originY: "top",
    overlayX: "start",
    overlayY: "bottom",
  },
  {
    id: "above-end",
    offsetY: -TRIGGER_GAP_PX,
    originX: "end",
    originY: "top",
    overlayX: "end",
    overlayY: "bottom",
  },
];

/** The trigger's positions: the preferred one first, the rest as fallbacks. */
export function menuPositions(preferred?: MenuPositionIdentifier): DefaultMenuPosition[] {
  if (!preferred) {
    return defaultMenuPositions;
  }
  const match = defaultMenuPositions.find((p) => p.id === preferred);
  return match ? [match, ...defaultMenuPositions.filter((p) => p !== match)] : defaultMenuPositions;
}

/** Shared menu-item appearance, without a `display` utility. */
export const menuItemBaseStyles = [
  "tw-w-full",
  "tw-p-2",
  "tw-rounded-lg",
  "!tw-no-underline",
  "tw-cursor-pointer",
  "tw-border-none",
  "tw-bg-background",
  "tw-text-left",
  "focus-visible:tw-z-50",
  "focus-visible:tw-outline-none",
  "focus-visible:tw-ring-2",
  "focus-visible:tw-rounded-lg",
  "focus-visible:tw-ring-inset",
  "focus-visible:tw-ring-border-focus",
  "active:!tw-ring-0",
  "active:!tw-ring-offset-0",
  "disabled:hover:tw-bg-background",
  "disabled:tw-cursor-default",
  "disabled:!tw-text-fg-inactive",
  "aria-disabled:hover:tw-bg-background",
  "aria-disabled:tw-cursor-default",
  "aria-disabled:!tw-text-fg-inactive",
];

/** The default (primary) menu-item text/hover colors. */
export const menuItemPrimaryStyles = [
  "tw-text-fg-body",
  "hover:tw-text-fg-heading",
  "hover:tw-bg-bg-brand-softer",
  "focus-visible:tw-text-fg-heading",
  "focus-visible:tw-bg-bg-brand-softer",
];

const menuItemDangerStyles = [
  "tw-text-fg-danger",
  "hover:tw-text-fg-danger-strong",
  "hover:tw-bg-bg-danger-soft",
  "focus-visible:tw-text-fg-danger-strong",
  "focus-visible:tw-bg-bg-danger-soft",
];

type MenuPanelState = {
  ariaRole: "menu" | "dialog";
  /** `menu.keyManager().setFirstItemActive()`. */
  setFirstItemActive: () => void;
  /** The menu's `closed` output: a `bitMenuClose` click. */
  close: () => void;
  attachPanel: (el: HTMLElement | null) => void;
};

const MenuPanelContext = createContext<MenuPanelState | null>(null);

/** The open menu's controls, for content that manages focus itself (like the chip filter). */
export function useMenuPanel() {
  return useContext(MenuPanelContext);
}

export type MenuProps = {
  ariaRole?: "menu" | "dialog";
  ariaLabel?: string;
  /** `[slot=footer]` */
  footer?: ReactNode;
  /** `(closed)`: the menu closed. Called twice for an item click, as in Angular. */
  onClosed?: () => void;
  children?: ReactNode;
};

/**
 * `<bit-menu>`: the menu's content. Pass it to {@link MenuTrigger}'s `menu`; it renders in the
 * overlay while open, and nothing elsewhere.
 */
export function Menu({ ariaRole = "menu", ariaLabel, footer, children }: MenuProps) {
  const panel = useContext(MenuPanelContext);
  if (!panel) {
    return null;
  }

  const { attachPanel } = panel;
  const onContentClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement | null)?.closest("[data-bit-menu-close]")) {
      panel.close();
    }
  };

  return (
    <FocusTrap autoCapture={ariaRole === "dialog"}>
      <div
        ref={attachPanel}
        onClick={onContentClick}
        className="tw-flex tw-shrink-0 tw-flex-col tw-rounded-xl tw-border tw-border-solid tw-border-border-light tw-bg-bg-primary tw-shadow-lg tw-bg-clip-padding tw-overflow-y-auto"
        role={ariaRole}
        aria-label={ariaLabel}
        tabIndex={-1}
      >
        <div role="none" className="tw-p-2 tw-flex tw-flex-col tw-gap-1">
          {children}
        </div>
        <div
          role="none"
          className="tw-p-2 tw-border-0 tw-border-t tw-border-solid tw-border-border-base empty:tw-hidden"
        >
          {footer}
        </div>
      </div>
    </FocusTrap>
  );
}

/**
 * Renders a {@link Menu}'s content in place instead of in an overlay, like an Angular template
 * outlet on `menu.templateRef()`. Used by stories and static previews.
 */
export function InlineMenu({ children }: { children: ReactElement<MenuProps> }) {
  return (
    <MenuPanelContext.Provider
      value={{
        ariaRole: "menu",
        setFirstItemActive: () => {},
        close: () => {},
        attachPanel: () => {},
      }}
    >
      {children}
    </MenuPanelContext.Provider>
  );
}

type MenuItemOwnProps = {
  variant?: "primary" | "danger";
  disabled?: boolean;
  /** `[slot=start]` */
  start?: ReactNode;
  /** `[slot=end]` */
  end?: ReactNode;
  children?: ReactNode;
};

export type MenuItemProps =
  | ({ as?: "button" } & MenuItemOwnProps &
      Omit<ButtonHTMLAttributes<HTMLButtonElement>, "disabled">)
  | ({ as: "a" } & MenuItemOwnProps & AnchorHTMLAttributes<HTMLAnchorElement>);

/** `[bitMenuItem]`: a menu row. Clicking it closes the menu (`bitMenuClose`). */
export function MenuItem({
  as = "button",
  variant = "primary",
  disabled = false,
  start,
  end,
  className,
  children,
  ...rest
}: MenuItemProps) {
  return createElement(
    as,
    {
      ...rest,
      bitmenuitem: "",
      "data-bit-menu-close": "true",
      role: "menuitem",
      tabIndex: -1,
      disabled: disabled || undefined,
      className: cx(
        className,
        "tw-block",
        menuItemBaseStyles,
        variant === "danger" ? menuItemDangerStyles : menuItemPrimaryStyles,
      ),
    },
    <div className="tw-flex tw-w-full tw-justify-between tw-items-center tw-gap-2">
      {/*
        A projected bit-icon-tile has an inline host wrapping an inline-flex box, so it would gain
        a line box's worth of descender space and sit above the item's center. Force the host to
        be a flex box.
      */}
      <span className="tw-flex tw-gap-2 tw-items-center tw-overflow-hidden tw-text-sm tw-font-medium [&>bit-icon-tile]:tw-flex">
        {start}
        <span className="tw-truncate">{children}</span>
      </span>
      <span className="tw-flex tw-items-center tw-gap-2 tw-text-fg-body-subtle tw-text-xs empty:tw-hidden [&>bit-icon-tile]:tw-flex">
        {end}
      </span>
    </div>,
  );
}

/** `<bit-menu-divider>` */
export function MenuDivider() {
  return (
    <bit-menu-divider>
      <div className="tw-h-px tw-w-full tw-my-2 tw-bg-border-base" role="separator"></div>
    </bit-menu-divider>
  );
}

export type MenuTriggerHandle = {
  isOpen: () => boolean;
  /** Opens at the pointer, or moves an open menu there. Prevents the native context menu. */
  toggleMenuOnRightClick: (event: MouseEvent | ReactMouseEvent) => void;
};

type TriggerElementProps = {
  ref?: Ref<HTMLElement>;
  role?: string;
  "aria-expanded"?: "true" | "false";
  "aria-haspopup"?: "menu" | "dialog";
};

export type MenuTriggerProps = {
  /** A {@link Menu} element. */
  menu: ReactElement<MenuProps>;
  /** Preferred opening position; the others are fallbacks. */
  menuPosition?: MenuPositionIdentifier;
  /** The trigger's `role`. */
  role?: string;
  /**
   * Render the empty `<bit-menu>` host after the trigger, where Angular templates usually put it.
   * Set false when the caller renders it elsewhere, e.g. outside a flex container.
   */
  host?: boolean;
  /** Called when the menu opens or closes, the counterpart of reading `isOpen()`. */
  onOpenChange?: (open: boolean) => void;
  ref?: Ref<MenuTriggerHandle>;
  /** The trigger element, or a function of the open state that returns it. */
  children:
    ReactElement<TriggerElementProps> | ((open: boolean) => ReactElement<TriggerElementProps>);
};

type Opened = { origin: Element | { x: number; y: number }; contextMenu: boolean };

/**
 * `[bitMenuTriggerFor]`: opens `menu` below its child on click. Escape (and Tab, for a `menu`
 * role) or a backdrop click closes it and returns focus to the trigger. Arrow keys move between
 * items, wrapping and skipping disabled ones.
 *
 * The `<bit-menu>` host renders right after the trigger, where Angular templates put it.
 */
export function MenuTrigger({
  menu,
  menuPosition,
  role = "button",
  host = true,
  onOpenChange,
  ref,
  children,
}: MenuTriggerProps) {
  const [opened, setOpened] = useState<Opened | null>(null);
  const [triggerEl, setTriggerEl] = useState<HTMLElement | null>(null);
  const panelEl = useRef<HTMLElement | null>(null);
  const overlay = useRef<OverlayHandle | null>(null);
  const activeIndex = useRef(-1);
  const isOpen = opened != null;
  const isOpenRef = useRef(false);
  const ariaRole = menu.props.ariaRole ?? "menu";

  const items = (): HTMLElement[] =>
    panelEl.current
      ? Array.from(panelEl.current.querySelectorAll<HTMLElement>("[bitmenuitem]"))
      : [];

  const setActive = (index: number) => {
    activeIndex.current = index;
    items()[index]?.focus();
  };

  const setFirstItemActive = () => {
    const list = items();
    setActive(list.findIndex((item) => !item.hasAttribute("disabled")));
  };

  /** `FocusKeyManager` with `withWrap()` and a disabled skip predicate. */
  const moveActive = (delta: 1 | -1) => {
    const list = items();
    if (list.length === 0) {
      return;
    }
    for (let i = 1; i <= list.length; i++) {
      const index = (activeIndex.current + delta * i + list.length) % list.length;
      if (!list[index].hasAttribute("disabled")) {
        setActive(index);
        return;
      }
    }
  };

  const open = (origin: Opened["origin"], contextMenu: boolean) => {
    isOpenRef.current = true;
    activeIndex.current = -1;
    setOpened({ origin, contextMenu });
    onOpenChange?.(true);
  };

  const destroyMenu = () => {
    if (!isOpenRef.current) {
      return;
    }
    isOpenRef.current = false;
    setOpened(null);
    onOpenChange?.(false);
    menu.props.onClosed?.();
  };

  /** The close events: Escape/Tab, a backdrop click, or the menu's `closed`. */
  const closeAndFocusTrigger = () => {
    triggerEl?.focus();
    destroyMenu();
  };

  const toggleMenuOnRightClick = (event: MouseEvent | ReactMouseEvent) => {
    event.preventDefault();
    const point = { x: event.clientX, y: event.clientY };
    if (isOpenRef.current) {
      setOpened((current) => (current ? { ...current, origin: point } : current));
    } else {
      open(point, true);
    }
  };

  useImperativeHandle(ref, () => ({ isOpen: () => isOpenRef.current, toggleMenuOnRightClick }));

  const onKeydown = (event: KeyboardEvent) => {
    const closeKeys = ariaRole === "menu" ? ["Escape", "Tab"] : ["Escape"];
    if (closeKeys.includes(event.key)) {
      // Keeps Escape from also closing a parent, like a dialog or the extension window
      if (
        event.key === "Escape" &&
        !(event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      ) {
        event.preventDefault();
      }
      closeAndFocusTrigger();
      return;
    }
    if (ariaRole !== "menu") {
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      return;
    }
    if (event.key === "ArrowDown") {
      moveActive(1);
      event.preventDefault();
    } else if (event.key === "ArrowUp") {
      moveActive(-1);
      event.preventDefault();
    }
  };

  // `outsidePointerEvents().pipe(skip(1))`: the event that opened a context menu doesn't count.
  const outsideSeen = useRef(0);
  const onOutsidePointer = () => {
    if (outsideSeen.current++ === 0) {
      return;
    }
    destroyMenu();
  };

  const panelState: MenuPanelState = {
    ariaRole,
    setFirstItemActive,
    // The menu emits `closed`, and the trigger's destroy emits it again.
    close: () => {
      menu.props.onClosed?.();
      closeAndFocusTrigger();
    },
    attachPanel: (el) => {
      panelEl.current = el;
    },
  };

  // `setFirstItemActive()` once attached: this runs after the overlay's own layout effect.
  const contextOpen = opened?.contextMenu;
  useLayoutEffect(() => {
    if (isOpen && ariaRole === "menu") {
      setFirstItemActive();
    }
    // Only on open, not when a context menu moves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, contextOpen]);

  const child = typeof children === "function" ? children(isOpen) : children;
  const childProps = child.props;
  const attachTrigger = useMergeRefs(childProps.ref, setTriggerEl);

  // `@HostListener("click")`: a native listener, so no ref-reading handler is passed to
  // `cloneElement` during render.
  const toggle = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    toggle.current = () => {
      if (isOpenRef.current) {
        destroyMenu();
      } else if (triggerEl) {
        outsideSeen.current = 0;
        open(triggerEl, false);
      }
    };
  });
  useEffect(() => {
    if (!triggerEl) {
      return;
    }
    const onClick = () => toggle.current();
    triggerEl.addEventListener("click", onClick);
    return () => triggerEl.removeEventListener("click", onClick);
  }, [triggerEl]);

  const trigger = cloneElement(child, {
    ref: attachTrigger,
    role,
    "aria-expanded": isOpen ? "true" : "false",
    "aria-haspopup": ariaRole,
  });

  return (
    <>
      <TooltipSuppressedContext.Provider value={isOpen}>
        {trigger}
      </TooltipSuppressedContext.Provider>
      {host && <bit-menu />}
      {opened && (
        <ConnectedOverlay
          key={opened.contextMenu ? "context" : "anchored"}
          ref={overlay}
          origin={opened.origin}
          positions={menuPositions(menuPosition)}
          push
          locked={!opened.contextMenu}
          panelClass="bit-menu-panel"
          hasBackdrop={!opened.contextMenu}
          backdropClass={["cdk-overlay-transparent-backdrop", "bit-menu-panel-backdrop"]}
          onBackdropClick={closeAndFocusTrigger}
          onKeydown={onKeydown}
          onOutsidePointer={onOutsidePointer}
        >
          <MenuPanelContext.Provider value={panelState}>{menu}</MenuPanelContext.Provider>
        </ConnectedOverlay>
      )}
    </>
  );
}
