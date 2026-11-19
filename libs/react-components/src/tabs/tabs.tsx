import {
  Children,
  isValidElement,
  KeyboardEvent,
  ReactElement,
  ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";

import { Berry } from "../berry/berry";
import { Icon } from "../icon/icon";
import { Menu, MenuItem, MenuTrigger } from "../menu/menu";
import { useOverflowList } from "../overflow-list/use-overflow-list";
import type { BitwardenIcon } from "../shared/icon";
import { cx } from "../shared/cx";

export const TAB_LABEL_CONTENT_CLASSES =
  "tw-flex tw-items-center tw-gap-1.5 tw-h-6 tw-rounded group-focus-visible/tab-list-item:tw-ring-2 group-focus-visible/tab-list-item:tw-ring-border-focus";

const itemClasses =
  "tw-block tw-relative tw-h-full tw-max-w-fit tw-whitespace-nowrap tw-pb-3 tw-text-sm tw-font-medium tw-bg-transparent tw-outline-none tw-group/tab-list-item tw-transition after:tw-content-[''] after:tw-w-full after:tw-h-[2px] after:tw-bg-bg-brand after:tw-absolute after:-tw-bottom-px after:tw-inset-x-0 after:tw-transition-opacity after:tw-opacity-0";

export type TabProps = {
  label: string;
  children: ReactNode;
  disabled?: boolean;
  berryValue?: number;
  startIcon?: BitwardenIcon;
  endIcon?: BitwardenIcon;
  contentTabIndex?: number;
};

/** Declarative tab definition consumed by `TabGroup`. */
export function Tab(_props: TabProps): null {
  void _props;
  return null;
}

export type TabChangeEvent = { index: number; tab: TabProps };

export type TabGroupProps = {
  children: ReactNode;
  label?: string;
  selectedIndex?: number;
  defaultSelectedIndex?: number;
  preserveContent?: boolean;
  onSelectedIndexChange?: (index: number) => void;
  onSelectedTabChange?: (event: TabChangeEvent) => void;
  className?: string;
};

function tabChildren(children: ReactNode): ReactElement<TabProps>[] {
  return Children.toArray(children).filter(
    (child): child is ReactElement<TabProps> => isValidElement(child) && child.type === Tab,
  );
}

function clamp(index: number, length: number) {
  return Math.min(Math.max(Number.isFinite(index) ? index : 0, 0), Math.max(0, length - 1));
}

export function TabGroup({
  children,
  label = "",
  selectedIndex,
  defaultSelectedIndex = 0,
  preserveContent = false,
  onSelectedIndexChange,
  onSelectedTabChange,
  className,
}: TabGroupProps) {
  const tabs = tabChildren(children);
  const controlled = selectedIndex != null;
  const [internalIndex, setInternalIndex] = useState(() =>
    clamp(defaultSelectedIndex, tabs.length),
  );
  const current = clamp(controlled ? selectedIndex : internalIndex, tabs.length);
  const previous = useRef(current);
  const [visited, setVisited] = useState(() => new Set([current]));
  const groupId = useId().replace(/:/g, "");
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const list = useOverflowList({
    itemKeys: tabs.map((tab, index) => tab.key ?? `${tab.props.label}-${index}`),
    gap: 24,
    pinIndex: current,
  });
  const { attachList } = list;

  useEffect(() => {
    // Controlled selections must join the preserved set just like click selections.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setVisited((seen) => (seen.has(current) ? seen : new Set(seen).add(current)));
    if (previous.current !== current && tabs[current]) {
      onSelectedTabChange?.({ index: current, tab: tabs[current].props });
      previous.current = current;
    }
  }, [current, onSelectedTabChange, tabs]);

  const select = (index: number) => {
    if (tabs[index]?.props.disabled || index === current) return;
    setVisited((seen) => new Set(seen).add(index));
    if (!controlled) setInternalIndex(index);
    onSelectedIndexChange?.(index);
  };

  const moveFocus = (event: KeyboardEvent<HTMLDivElement>) => {
    const enabled = tabs
      .map((tab, index) => (!tab.props.disabled && !buttons.current[index]?.hidden ? index : -1))
      .filter((i) => i >= 0);
    const focused = buttons.current.findIndex((button) => button === document.activeElement);
    if (focused < 0 || enabled.length === 0) return;
    let target: number | undefined;
    if (event.key === "Home") target = enabled[0];
    if (event.key === "End") target = enabled.at(-1);
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      const at = enabled.indexOf(focused);
      const delta = event.key === "ArrowRight" ? 1 : -1;
      target = enabled[(at + delta + enabled.length) % enabled.length];
    }
    if (target != null) {
      event.preventDefault();
      buttons.current[target]?.focus();
    }
  };

  return (
    <bit-tab-group className={cx("tw-block", className)}>
      <bit-tab-header className="tw-flex tw-items-end tw-border-0 tw-border-b tw-border-solid tw-border-border-base">
        <div
          ref={attachList}
          {...list.listProps}
          role="tablist"
          aria-label={label}
          onKeyDown={moveFocus}
          className={cx(
            "tw-inline-flex tw-flex-nowrap tw-w-full tw-min-w-0 tw-leading-5",
            !list.ready && "tw-invisible",
          )}
          style={list.style}
        >
          {tabs.map((tab, index) => {
            const active = index === current;
            return (
              <button
                {...list.itemProps(index)}
                key={tab.key ?? index}
                ref={(node) => {
                  buttons.current[index] = node;
                }}
                type="button"
                role="tab"
                id={`bit-tab-label-${groupId}-${index}`}
                aria-selected={active}
                aria-controls={`bit-tab-content-${groupId}-${index}`}
                tabIndex={active ? 0 : -1}
                disabled={tab.props.disabled}
                className={cx(
                  itemClasses,
                  active && "tw-font-semibold after:tw-opacity-100 !tw-text-fg-brand",
                  !active && !tab.props.disabled && "!tw-text-fg-body hover:!tw-text-fg-brand",
                  tab.props.disabled && "tw-cursor-default !tw-text-fg-inactive",
                )}
                onClick={() => select(index)}
              >
                <span className={TAB_LABEL_CONTENT_CLASSES}>
                  {tab.props.startIcon && (
                    <Icon name={tab.props.startIcon} className="tw-text-base" />
                  )}
                  <span className="tw-min-w-0 tw-truncate">{tab.props.label}</span>
                  {/* `@if (tab.berryValue())`: 0 shows no berry. */}
                  {!!tab.props.berryValue && <Berry value={tab.props.berryValue} />}
                  {tab.props.endIcon && <Icon name={tab.props.endIcon} className="tw-text-base" />}
                </span>
              </button>
            );
          })}
          <span {...list.triggerProps} className="tw-relative tw-shrink-0">
            <MenuTrigger
              host={null}
              menu={
                <Menu>
                  {list.overflow.map((index) => (
                    <MenuItem
                      key={index}
                      disabled={tabs[index].props.disabled}
                      onClick={() => select(index)}
                    >
                      {tabs[index].props.label}
                    </MenuItem>
                  ))}
                </Menu>
              }
            >
              <button type="button" className={itemClasses} tabIndex={-1}>
                <span className={TAB_LABEL_CONTENT_CLASSES}>
                  More <Berry value={list.overflow.length} />
                  <Icon name="bwi-angle-down" />
                </span>
              </button>
            </MenuTrigger>
          </span>
        </div>
      </bit-tab-header>
      <div className="tw-pt-5">
        {tabs.map((tab, index) => {
          const active = index === current;
          return (
            <bit-tab-body
              key={tab.key ?? index}
              role="tabpanel"
              id={`bit-tab-content-${groupId}-${index}`}
              aria-labelledby={`bit-tab-label-${groupId}-${index}`}
              tabIndex={tab.props.contentTabIndex}
              hidden={!active}
            >
              {(active || (preserveContent && visited.has(index))) && tab.props.children}
            </bit-tab-body>
          );
        })}
      </div>
    </bit-tab-group>
  );
}

export type TabLink = {
  label: string;
  href?: string;
  active?: boolean;
  disabled?: boolean;
  berryValue?: number;
  startIcon?: BitwardenIcon;
  endIcon?: BitwardenIcon;
  /** `<ng-content select="[slot=end]">`, after the end icon. */
  end?: ReactNode;
  onClick?: () => void;
};

/**
 * Route-library-neutral navigation tabs (`bit-tab-nav-bar` + `bit-tab-link`); callers provide the
 * resolved href and active state. One link is the tab stop (the active one, else the first
 * enabled one); arrows, Home and End move between links, and Space follows a link, as the
 * Angular `FocusKeyManager` does. No overflow "More" menu yet.
 */
export function TabNavBar({ links, label = "" }: { links: TabLink[]; label?: string }) {
  const refs = useRef<Array<HTMLAnchorElement | null>>([]);
  const activeIdx = links.findIndex((link) => link.active && !link.disabled);
  const focusableIdx = activeIdx >= 0 ? activeIdx : links.findIndex((link) => !link.disabled);
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const enabled = links.map((link, i) => (!link.disabled ? i : -1)).filter((i) => i >= 0);
    const focused = refs.current.findIndex((link) => link === document.activeElement);
    if (focused < 0 || enabled.length === 0) return;
    if (event.code === "Space") {
      event.preventDefault();
      refs.current[focused]?.click();
      return;
    }
    let target: number | undefined;
    if (event.key === "Home") target = enabled[0];
    if (event.key === "End") target = enabled.at(-1);
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      const at = enabled.indexOf(focused);
      const delta = event.key === "ArrowRight" ? 1 : -1;
      target = enabled[(at + delta + enabled.length) % enabled.length];
    }
    if (target != null) {
      event.preventDefault();
      refs.current[target]?.focus();
    }
  };
  return (
    <bit-tab-nav-bar className="tw-block">
      <bit-tab-header
        className="tw-flex tw-items-end tw-border-0 tw-border-b tw-border-solid tw-border-border-base"
        onKeyDown={onKeyDown}
      >
        <nav
          aria-label={label}
          className="tw-inline-flex tw-flex-nowrap tw-w-full tw-min-w-0 tw-gap-6 tw-leading-5"
        >
          {links.map((link, index) => (
            <bit-tab-link
              key={`${link.label}-${index}`}
              className="tw-block tw-max-w-fit tw-shrink-0"
            >
              <a
                ref={(node) => {
                  refs.current[index] = node;
                }}
                role="link"
                href={link.disabled ? undefined : link.href}
                aria-current={link.active ? "page" : undefined}
                aria-disabled={link.disabled || undefined}
                tabIndex={index === focusableIdx ? 0 : -1}
                className={cx(
                  itemClasses,
                  link.active && "tw-font-semibold after:tw-opacity-100 !tw-text-fg-brand",
                  !link.active && !link.disabled && "!tw-text-fg-body hover:!tw-text-fg-brand",
                  link.disabled && "tw-cursor-default !tw-text-fg-inactive",
                )}
                onClick={(event) => {
                  if (link.disabled) event.preventDefault();
                  else link.onClick?.();
                }}
              >
                <span className={TAB_LABEL_CONTENT_CLASSES}>
                  {link.startIcon && <Icon name={link.startIcon} className="tw-text-base" />}
                  <span className="tw-min-w-0 tw-truncate">{link.label}</span>
                  {/* `@if (berryValue())`: 0 shows no berry. */}
                  {!!link.berryValue && <Berry value={link.berryValue} />}
                  {link.endIcon && <Icon name={link.endIcon} className="tw-text-base" />}
                  {link.end}
                </span>
              </a>
            </bit-tab-link>
          ))}
        </nav>
      </bit-tab-header>
    </bit-tab-nav-bar>
  );
}
