import {
  KeyboardEvent as ReactKeyboardEvent,
  ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { useI18n } from "@bitwarden/react-core";

import { Icon } from "../icon/icon";
import { useModifierKey } from "../kbd/kbd";
import { Menu, MenuDivider, MenuItem, MenuTrigger } from "../menu/menu";
import { useOverflowList } from "../overflow-list/use-overflow-list";
import { cx } from "../shared/cx";
import type { BitwardenIcon } from "../shared/icon";
import { useTableV2 } from "../table/v2/table-v2";
import { useTooltip } from "../tooltip/tooltip";

export type BulkAction = {
  id: string;
  label: string;
  icon: BitwardenIcon;
  action: () => void;
  disabled?: boolean;
};
export type BulkAdditionalAction = Omit<BulkAction, "icon"> & { icon?: BitwardenIcon };
export type BulkActionsBarProps = {
  selectedCount?: number;
  onClear?: () => void;
  actions?: readonly BulkAction[];
  additionalActions?: readonly BulkAdditionalAction[];
  className?: string;
};

/**
 * Slack between the bar's intrinsic width and the wrapper width that triggers compact mode, as in
 * Angular's `COMPACT_THRESHOLD_BUFFER_PX`.
 */
const COMPACT_THRESHOLD_BUFFER_PX = 48;
const CLEAR_KEY = "clear";
const TRIGGER_KEY = "overflow";

const dividerClasses =
  "tw-relative tw-shrink-0 after:tw-content-[''] after:tw-absolute after:tw-bg-bg-brand-strong after:tw-w-px after:tw-h-8 after:tw-end-0 after:tw-translate-x-[calc(theme(spacing.2)_+_1px)] after:tw-inset-y-0 after:tw-my-auto";

function actionClasses(compact: boolean) {
  return cx(
    "tw-inline-flex tw-items-center tw-gap-2 tw-shrink-0 tw-text-sm !tw-text-fg-contrast !tw-no-underline tw-bg-transparent tw-border-none tw-cursor-pointer tw-rounded-lg hover:tw-bg-bg-hover-contrast focus-visible:tw-bg-bg-hover-contrast focus-visible:tw-outline-none focus-visible:tw-ring-2 focus-visible:tw-ring-inset focus-visible:tw-ring-border-focus-contrast disabled:!tw-text-fg-inactive disabled:tw-cursor-default disabled:hover:tw-bg-transparent aria-disabled:!tw-text-fg-inactive aria-disabled:tw-cursor-default aria-disabled:hover:tw-bg-transparent",
    compact ? "tw-p-2" : "tw-px-3 tw-py-2",
  );
}

function measureWidth(el: HTMLElement): number {
  return Math.ceil(el.getBoundingClientRect().width);
}

/** Temporarily unhide an overflow-hidden item so its width can be read. */
function reveal(el: HTMLElement): () => void {
  const prevHidden = el.hidden;
  const prevDisplay = el.style.display;
  el.hidden = false;
  el.style.display = "";
  return () => {
    el.hidden = prevHidden;
    el.style.display = prevDisplay;
  };
}

function focusVisible(el: HTMLElement) {
  el.focus({ focusVisible: true } as FocusOptions & { focusVisible?: boolean });
}

type ActionButtonProps = {
  rovingKey: string;
  icon: BitwardenIcon;
  label: string;
  compact: boolean;
  /** The additional-actions trigger stays icon-only and labels itself. */
  iconOnly?: boolean;
  tabIndex: number;
  disabled?: boolean;
  className?: string;
  onFocusKey: (key: string) => void;
  onClick?: () => void;
  extraProps?: Record<string, unknown>;
};

/** `button[bitBulkActionButton]`: compact hides the label, which moves to a tooltip and aria-label. */
function ActionButton({
  rovingKey,
  icon,
  label,
  compact,
  iconOnly = false,
  tabIndex,
  disabled,
  className,
  onFocusKey,
  onClick,
  extraProps,
}: ActionButtonProps) {
  const labelHidden = compact || iconOnly;
  const { tooltip, triggerRef, triggerProps } = useTooltip({
    content: labelHidden && !iconOnly ? label : "",
    suppressed: !labelHidden || iconOnly,
  });
  return (
    <>
      <button
        {...extraProps}
        ref={triggerRef}
        type="button"
        data-bulk-action={rovingKey}
        tabIndex={tabIndex}
        disabled={disabled}
        aria-label={labelHidden ? label : undefined}
        title={labelHidden && !iconOnly ? label : undefined}
        className={cx(actionClasses(compact || iconOnly), className)}
        onMouseEnter={triggerProps.onMouseEnter}
        onMouseLeave={triggerProps.onMouseLeave}
        onBlur={triggerProps.onBlur}
        onFocus={(event) => {
          triggerProps.onFocus(event);
          onFocusKey(rovingKey);
        }}
        onClick={onClick}
      >
        <Icon name={icon} className={cx("tw-leading-none", labelHidden && "tw-text-lg")} />
        <span data-bulk-label="" className={labelHidden ? "tw-hidden" : undefined}>
          {label}
        </span>
      </button>
      {tooltip}
    </>
  );
}

/** Fixed bottom selection toolbar with overflow and Cmd/Ctrl+B focus toggling. */
export function BulkActionsBar({
  selectedCount,
  onClear,
  actions = [],
  additionalActions = [],
  className,
}: BulkActionsBarProps) {
  const { t } = useI18n();
  const table = useTableV2();
  const count = selectedCount ?? table?.selectedCount ?? 0;
  const visible = count > 0;
  const modifierKey = useModifierKey();
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  // The roving key that last held focus inside the bar; lets focus repair tell a hidden, focused
  // button (whose focus the browser already dropped to <body>) from one merely holding tabindex=0.
  const focusedKey = useRef<string | null>(null);

  // Defaults to compact so the first pass measures the compact shell, as in Angular.
  const [compact, setCompact] = useState(true);
  const [wrapperWidth, setWrapperWidth] = useState(0);
  const [reservedShellWidth, setReservedShellWidth] = useState(0);
  const intrinsicWidth = useRef(0);
  const [activeKey, setActiveKey] = useState(CLEAR_KEY);

  const containerWidth =
    wrapperWidth === 0 || reservedShellWidth === 0
      ? null
      : Math.max(0, wrapperWidth - reservedShellWidth);
  const list = useOverflowList({
    itemKeys: actions.map((action) => action.id),
    gap: 8,
    alwaysShowTrigger: additionalActions.length > 0,
    containerWidth,
  });
  const { attachList, remeasure, host } = list;
  const overflowed = useMemo(
    () => list.overflow.map((index) => actions[index]).filter(Boolean),
    [actions, list.overflow],
  );

  // `observedWidth(wrapper)`.
  useLayoutEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    setWrapperWidth(wrapper.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setWrapperWidth(wrapper.clientWidth));
    observer.observe(wrapper);
    return () => observer.disconnect();
  }, []);

  // Compact engages when the wrapper is narrower than the bar's full-label width.
  useEffect(() => {
    if (wrapperWidth === 0 || intrinsicWidth.current === 0) return;
    setCompact(wrapperWidth < intrinsicWidth.current + COMPACT_THRESHOLD_BUFFER_PX);
  }, [wrapperWidth]);

  // Measure the full-label intrinsic width whenever the action set changes.
  const actionKey = actions.map((action) => action.id).join("\u0000");
  useLayoutEffect(() => {
    const bar = barRef.current;
    const wrapper = wrapperRef.current;
    if (!bar || !wrapper || !host || !list.ready || actions.length === 0) return;
    const restore = Array.from(host.querySelectorAll<HTMLElement>("[bitoverflowitem]")).map(reveal);
    const labels = Array.from(
      bar.querySelectorAll<HTMLElement>("[data-bulk-label]:not([data-icon-only] *)"),
    );
    const previousMinWidth = bar.style.minWidth;
    bar.style.minWidth = "max-content";
    labels.forEach((label) => (label.style.display = "inline"));
    const width = measureWidth(bar);
    labels.forEach((label) => (label.style.display = ""));
    bar.style.minWidth = previousMinWidth;
    restore.forEach((undo) => undo());
    if (width === 0) return;
    intrinsicWidth.current = width;
    setCompact(wrapper.clientWidth < width + COMPACT_THRESHOLD_BUFFER_PX);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- remeasure on item-set changes only
  }, [actionKey, list.ready, host]);

  // Density changes button widths; the overflow list only remeasures on item-set changes.
  useEffect(() => {
    remeasure();
  }, [compact, remeasure]);

  // The non-overflow shell (count + clear), read only at compact density.
  useLayoutEffect(() => {
    const bar = barRef.current;
    if (!bar || !host || !list.ready || !compact) return;
    const restore = Array.from(host.querySelectorAll<HTMLElement>("[bitoverflowitem]")).map(reveal);
    const shell = measureWidth(bar) - measureWidth(host);
    restore.forEach((undo) => undo());
    if (shell > 0) setReservedShellWidth(shell);
  }, [count, compact, list.ready, host]);

  const rovingKeys = useMemo(
    () => [CLEAR_KEY, ...actions.map((action) => action.id), TRIGGER_KEY],
    [actions],
  );
  const elementFor = useCallback(
    (key: string) =>
      barRef.current?.querySelector<HTMLButtonElement>(`[data-bulk-action="${CSS.escape(key)}"]`) ??
      null,
    [],
  );
  const available = useCallback(
    (key: string) => {
      const el = elementFor(key);
      return el != null && !el.disabled && !el.hidden && el.style.display !== "none";
    },
    [elementFor],
  );
  const availableKeys = () => rovingKeys.filter(available);

  // Focus repair: packing the active button into the menu, hiding the trigger, or disabling the
  // active button would otherwise leave no tab stop in the toolbar.
  useLayoutEffect(() => {
    if (available(activeKey)) return;
    const next = rovingKeys.find(available);
    if (next === undefined) return;
    const active = document.activeElement;
    const hadFocus =
      active === elementFor(activeKey) ||
      ((active == null || active === document.body) && focusedKey.current === activeKey);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reacts to the overflow list's DOM hiding, as in Angular
    setActiveKey(next);
    if (hadFocus) {
      const el = elementFor(next);
      if (el) focusVisible(el);
    }
  }, [activeKey, rovingKeys, available, elementFor, list.overflow, list.triggerHidden, actions]);

  const onFocusKey = (key: string) => {
    focusedKey.current = key;
    setActiveKey(key);
  };
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!barRef.current?.contains(event.target as Node)) focusedKey.current = null;
    };
    const onFocusIn = (event: FocusEvent) => {
      if (!barRef.current?.contains(event.target as Node)) focusedKey.current = null;
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("focusin", onFocusIn);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("focusin", onFocusIn);
    };
  }, []);

  const restorePreviousFocus = useCallback(() => {
    const prev = previousFocus.current;
    previousFocus.current = null;
    if (prev && prev.isConnected && !prev.hasAttribute("disabled") && prev.tabIndex !== -1) {
      prev.focus();
    } else {
      document.body.focus();
    }
  }, []);

  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      // Cmd+B (Mac) or Ctrl+B (Windows/Linux): exactly one of metaKey/ctrlKey.
      if (!visible || event.key.toLowerCase() !== "b" || event.metaKey === event.ctrlKey) return;
      event.preventDefault();
      const active = document.activeElement as HTMLElement | null;
      if (active && barRef.current?.contains(active)) {
        restorePreviousFocus();
        return;
      }
      previousFocus.current = active && active !== document.body ? active : null;
      // `setFirstItemActive`: the first available item, which is the clear button.
      const first = rovingKeys.find(available);
      const el = first ? elementFor(first) : null;
      if (first && el) {
        setActiveKey(first);
        focusVisible(el);
      }
    };
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, [visible, rovingKeys, available, elementFor, restorePreviousFocus]);

  const onKeyDown = (event: ReactKeyboardEvent) => {
    const keys = availableKeys();
    if (keys.length === 0) return;
    const current = keys.indexOf(activeKey);
    let next: number | undefined;
    if (event.key === "ArrowRight") next = (current + 1) % keys.length;
    if (event.key === "ArrowLeft") next = (current - 1 + keys.length) % keys.length;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = keys.length - 1;
    if (next === undefined) return;
    event.preventDefault();
    const el = elementFor(keys[next]);
    if (el) {
      setActiveKey(keys[next]);
      focusVisible(el);
    }
  };

  const clear = () => {
    table?.clearSelection();
    onClear?.();
    restorePreviousFocus();
  };

  const menu: ReactNode = (
    <Menu>
      {overflowed.map((action) => (
        <MenuItem
          key={action.id}
          type="button"
          disabled={action.disabled}
          start={<Icon name={action.icon} />}
          onClick={action.action}
        >
          {action.label}
        </MenuItem>
      ))}
      {overflowed.length > 0 && additionalActions.length > 0 && <MenuDivider />}
      {additionalActions.map((action) => (
        <MenuItem
          key={action.id}
          type="button"
          disabled={action.disabled}
          start={action.icon ? <Icon name={action.icon} /> : undefined}
          onClick={action.action}
        >
          {action.label}
        </MenuItem>
      ))}
    </Menu>
  );
  const tabIndexFor = (key: string) => (activeKey === key ? 0 : -1);

  return (
    <bit-bulk-actions-bar className={className}>
      <div
        ref={wrapperRef}
        className="tw-pointer-events-none tw-fixed tw-bottom-0 tw-inset-x-0 tw-z-50 tw-flex tw-justify-center"
      >
        <div role="status" aria-live="polite" className="tw-sr-only">
          {count === 0
            ? t("selectionCleared")
            : t("bulkActionsBarAnnouncement", count, `${modifierKey}+B`)}
        </div>
        <div
          ref={barRef}
          role="toolbar"
          aria-label={t("bulkActionsBar")}
          aria-orientation="horizontal"
          aria-hidden={!visible || undefined}
          inert={!visible ? true : undefined}
          onKeyDown={onKeyDown}
          className={cx(
            "tw-mb-4 tw-flex tw-items-center tw-gap-[17px] tw-p-2 tw-rounded-xl tw-bg-bg-brand-stronger tw-transition-[transform,opacity] tw-duration-200 tw-ease-out tw-max-w-full",
            visible ? "tw-pointer-events-auto" : "tw-translate-y-[110%] tw-opacity-0",
          )}
        >
          <span className={cx("tw-flex tw-gap-1.5 tw-px-2 tw-text-sm", dividerClasses)}>
            <span className="tw-font-semibold tw-text-fg-contrast">{count}</span>
            <span className="tw-text-fg-contrast-strong">{t("selectedLowercase")}</span>
          </span>
          <ActionButton
            rovingKey={CLEAR_KEY}
            icon="bwi-clear"
            label={t("clear")}
            compact={compact}
            tabIndex={tabIndexFor(CLEAR_KEY)}
            className={dividerClasses}
            onFocusKey={onFocusKey}
            onClick={clear}
          />
          <div
            ref={attachList}
            {...list.listProps}
            style={list.style}
            className={cx(
              "tw-flex tw-min-w-0 tw-flex-auto tw-items-center",
              (!list.ready || containerWidth === null) && "tw-invisible",
            )}
          >
            {actions.map((action, index) => (
              <ActionButton
                key={action.id}
                rovingKey={action.id}
                icon={action.icon}
                label={action.label}
                compact={compact}
                tabIndex={tabIndexFor(action.id)}
                disabled={action.disabled}
                onFocusKey={onFocusKey}
                onClick={action.action}
                extraProps={list.itemProps(index)}
              />
            ))}
            <MenuTrigger menu={menu} menuPosition="above-end">
              <button
                {...list.triggerProps}
                type="button"
                data-bulk-action={TRIGGER_KEY}
                data-icon-only=""
                tabIndex={tabIndexFor(TRIGGER_KEY)}
                className={actionClasses(true)}
                aria-label={t("additionalActions")}
                onFocus={() => onFocusKey(TRIGGER_KEY)}
              >
                <Icon name="bwi-ellipsis-v" className="tw-leading-none tw-text-lg" />
                <span className="tw-hidden">{t("additionalActions")}</span>
              </button>
            </MenuTrigger>
          </div>
        </div>
      </div>
    </bit-bulk-actions-bar>
  );
}
