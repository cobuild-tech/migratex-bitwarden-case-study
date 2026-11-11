import { CSSProperties, MouseEvent, useEffect, useLayoutEffect, useRef, useState } from "react";

import { compareValues } from "@bitwarden/common/platform/misc/compare-values";
import { useI18n } from "@bitwarden/react-core";

import type { BitwardenIcon } from "../shared/icon";

import { useAriaDisabledClickCapture } from "../a11y/aria-disabled-click-capture";
import { Icon } from "../icon/icon";
import { IconTile } from "../icon-tile/icon-tile";
import {
  IconTileOptions,
  resolveIconTileColor,
  resolveIconTileVariant,
} from "../icon-tile/icon-tile-options";
import { Menu, MenuItem, MenuTrigger, useMenuPanel } from "../menu/menu";
import { cx } from "../shared/cx";
import { HostAttributes } from "../shared/host-elements";

import { baseChipClasses } from "./base-chip";
import { ChipDismissButton } from "./chip";

/** An option in the chip filter's menu. `iconTile` takes precedence over `icon`. */
export type ChipFilterOption<T> = {
  value: T | null;
  label?: string;
  description?: string;
  metaData?: string;
  disabled?: boolean;
  iconTile?: IconTileOptions;
  /** The options nested under this one */
  children?: ChipFilterOption<T>[];
  icon?: BitwardenIcon;
  iconClass?: string;
};

export type ChipFilterProps<T> = Omit<HostAttributes, "onChange"> & {
  /** Text to show when no option is selected. */
  placeholderText: string;
  /** Icon to show when no option is selected, or the selected one has none. */
  placeholderIcon?: BitwardenIcon;
  options: ChipFilterOption<T>[];
  disabled?: boolean;
  fullWidth?: boolean;
  maxWidthClass?: `tw-max-w-${string}`;
  /**
   * The selected value, the counterpart of `writeValue`. Changing it selects the matching option;
   * selecting in the menu calls `onChange` and keeps the selection even if `value` isn't updated.
   */
  value?: T | null;
  /** `registerOnChange`: the selected option's value, or `null` once cleared. */
  onChange?: (value: T | null) => void;
};

function findOption<T>(
  tree: ChipFilterOption<T> | null | undefined,
  value: T | null,
): ChipFilterOption<T> | null {
  if (!tree) {
    return null;
  }
  if (tree.value !== null && compareValues(tree.value, value)) {
    return tree;
  }
  let result: ChipFilterOption<T> | null = null;
  tree.children?.some((node) => {
    result = findOption(node, value);
    return result;
  });
  return result;
}

function buildTree<T>(options: ChipFilterOption<T>[]) {
  const root: ChipFilterOption<T> = { children: options, value: null };
  const parents = new Map<ChipFilterOption<T>, ChipFilterOption<T>>();
  const markParents = (tree: ChipFilterOption<T>) => {
    tree.children?.forEach((child) => {
      parents.set(child, tree);
      markParents(child);
    });
  };
  markParents(root);
  return { root, parents };
}

/** Focuses the first item when the rendered options change, i.e. on submenu navigation. */
function FocusFirstItemOnChange({ options }: { options: unknown }): null {
  const panel = useMenuPanel();
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    panel?.setFirstItemActive();
  }, [options, panel]);
  return null;
}

/**
 * `<bit-chip-filter>`: a select shown as a chip, commonly used to filter lists or tables.
 *
 * @deprecated Use the filter menu (`bit-filter-menu`) instead.
 */
export function ChipFilter<T>({
  placeholderText,
  placeholderIcon,
  options,
  disabled = false,
  fullWidth = false,
  maxWidthClass,
  value,
  onChange,
  className,
  ...rest
}: ChipFilterProps<T>) {
  const { t } = useI18n();
  useAriaDisabledClickCapture();
  const [{ root, parents }, setTree] = useState(() => buildTree(options));
  const [selected, setSelected] = useState<ChipFilterOption<T> | null>(() =>
    value !== undefined ? findOption(buildTree(options).root, value) : null,
  );
  /**
   * The submenu being browsed, or `null` for the default: the selection's submenu (or its
   * parent's), else the root. `setOrResetRenderedOptions()` is setting this back to `null`.
   */
  const [browsing, setBrowsing] = useState<ChipFilterOption<T> | null>(null);
  const select = setSelected;
  const [menuWidth, setMenuWidth] = useState<number | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [button, setButton] = useState<HTMLButtonElement | null>(null);
  const [menuContent, setMenuContent] = useState<HTMLDivElement | null>(null);

  const renderedFor = (option: ChipFilterOption<T> | null, tree = root, map = parents) =>
    option ? ((option.children?.length ?? 0) > 0 ? option : (map.get(option) ?? null)) : tree;

  // New options rebuild the tree and re-find the selection in it.
  const [prevOptions, setPrevOptions] = useState(options);
  if (options !== prevOptions) {
    setPrevOptions(options);
    const next = buildTree(options);
    setTree(next);
    setBrowsing(next.root);
    if (selected?.value != null) {
      select(findOption(next.root, selected.value));
    }
  }

  // `writeValue`: a new value selects its option and shows the matching submenu.
  const [prevValue, setPrevValue] = useState(value);
  if (value !== prevValue) {
    setPrevValue(value);
    if (value !== undefined) {
      const option = findOption(root, value);
      select(option);
      setBrowsing(null);
    }
  }

  const rendered = browsing ?? renderedFor(selected);
  const label = selected?.label || placeholderText;
  const icon = selected?.icon ?? selected?.iconTile?.icon ?? placeholderIcon;

  const selectOption = (option: ChipFilterOption<T>) => {
    select(option);
    onChange?.(option.value ?? null);
  };

  const viewOption = (option: ChipFilterOption<T>, event: MouseEvent) => {
    setBrowsing(option);
    // The menu stays open
    event.preventDefault();
    event.stopPropagation();
  };

  const clear = () => {
    setBrowsing(null);
    select(null);
    onChange?.(null);
  };

  const handleMenuClosed = () => {
    setBrowsing(null);
    // Recalculated on the next open
    setMenuWidth(null);
  };

  /**
   * `setMenuWidth()` on click: the larger of the chip's width and the first menu item's. In Angular
   * the menu trigger's listener attaches the overlay first, so the item is measured in the open,
   * unsized menu. Here the click only requests the measurement, which runs once the content mounts.
   */
  const [measureRequested, setMeasureRequested] = useState(false);
  useEffect(() => {
    if (!button) {
      return;
    }
    const request = () => setMeasureRequested(true);
    // Native, so it runs alongside the menu trigger's own click listener, as in Angular.
    button.addEventListener("click", request);
    return () => button.removeEventListener("click", request);
  }, [button]);

  useLayoutEffect(() => {
    // A click that closed the menu leaves the request for the next open.
    if (!measureRequested || !menuContent) {
      return;
    }
    const chipWidth = button?.getBoundingClientRect()?.width ?? 0;
    const firstItem = menuContent?.querySelector("[bitmenuitem]");
    const firstMenuItemWidth = firstItem?.getBoundingClientRect()?.width ?? 0;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a DOM measurement, as in Angular
    setMenuWidth(Math.max(chipWidth, firstMenuItemWidth));
    setMeasureRequested(false);
  }, [measureRequested, menuContent, button]);

  const parent = rendered ? (parents.get(rendered) ?? null) : null;
  const menuStyle: CSSProperties | undefined = menuWidth ? { width: menuWidth + "px" } : undefined;

  const menu = (
    <Menu onClosed={handleMenuClosed}>
      {rendered && (
        <div
          ref={setMenuContent}
          className="tw-max-h-80 tw-min-w-32 tw-max-w-80 tw-text-sm"
          style={menuStyle}
        >
          <FocusFirstItemOnChange options={rendered} />
          {parent && (
            <>
              <MenuItem
                type="button"
                onClick={(event: MouseEvent) => viewOption(parent, event)}
                className="tw-text-[length:inherit]"
                title={t("backTo", parent.label ?? placeholderText)}
                start={<Icon name="bwi-angle-left" aria-hidden="true" />}
              >
                {t("backTo", parent.label ?? placeholderText)}
              </MenuItem>
              <MenuItem
                type="button"
                onClick={() => selectOption(rendered)}
                title={t("viewItemsIn", rendered.label)}
                className="tw-text-[length:inherit]"
                start={<Icon name="bwi-list" aria-hidden="true" />}
              >
                {t("viewItemsIn", rendered.label)}
              </MenuItem>
            </>
          )}
          {rendered.children?.map((option, i) => (
            <MenuItem
              key={String(option.value ?? i)}
              type="button"
              onClick={(event: MouseEvent) =>
                option.children?.length ? viewOption(option, event) : selectOption(option)
              }
              disabled={option.disabled}
              title={option.label}
              className="tw-text-[length:inherit]"
              aria-haspopup={option.children?.length ? "menu" : undefined}
              start={
                option.iconTile ? (
                  <IconTile
                    className="!tw-flex"
                    icon={option.iconTile.icon}
                    variant={resolveIconTileVariant(option.iconTile, option.disabled)}
                    color={resolveIconTileColor(option.iconTile, option.disabled)}
                    emphasis={option.iconTile.emphasis ?? "subtle"}
                    size="xs"
                  />
                ) : option.icon ? (
                  <Icon name={option.icon} className={option.iconClass} aria-hidden="true" />
                ) : undefined
              }
              end={
                option.children?.length ? (
                  <Icon name="bwi-angle-right" aria-hidden="true" />
                ) : undefined
              }
            >
              {option.label}
            </MenuItem>
          ))}
        </div>
      )}
    </Menu>
  );

  const endIcon = !selected ? (menuOpen ? "bwi-angle-up" : "bwi-angle-down") : undefined;
  const chipContentClasses =
    "tw-inline-flex tw-min-w-0 tw-w-full tw-max-w-full tw-items-center tw-justify-between tw-gap-1.5";

  return (
    <bit-chip-filter
      {...rest}
      bit-aria-disable="true"
      aria-disabled={disabled ? "true" : undefined}
      className={cx(
        className,
        baseChipClasses({
          variant: "filter",
          selected: selected != null,
          fullWidth,
          maxWidthClass,
          hasTrailingIcon: true,
        }),
        // Padding lives on the trigger button so the menu anchors to the chip's outer edges.
        "!tw-ps-0 !tw-py-0",
        fullWidth ? "tw-block tw-w-full" : "tw-inline-block",
      )}
    >
      <bit-chip-content className={chipContentClasses}>
        <MenuTrigger menu={menu} host={false} onOpenChange={setMenuOpen}>
          <button
            ref={setButton}
            {...{ "bit-chip-content": "" }}
            type="button"
            className={cx(
              chipContentClasses,
              "tw-truncate tw-bg-transparent hover:tw-bg-transparent tw-border-none tw-outline-none tw-w-full tw-text-[color:inherit] tw-text-[length:inherit] -tw-my-px tw-ps-2 tw-py-1",
              disabled && "tw-cursor-not-allowed",
            )}
            disabled={disabled}
            title={label}
          >
            {icon && <Icon name={icon} className="tw-text-base/5" />}
            <span className="tw-text-start tw-truncate tw-leading-5 tw-min-w-0 tw-flex-1">
              <span className="tw-block tw-truncate tw-min-w-0">{label}</span>
            </span>
            {endIcon && <Icon name={endIcon} className="tw-text-base/5" />}
          </button>
        </MenuTrigger>
        {selected && (
          <ChipDismissButton
            slot="end"
            type="button"
            aria-label={t("removeItem", label)}
            disabled={disabled}
            onClick={clear}
          />
        )}
      </bit-chip-content>
      <bit-menu />
    </bit-chip-filter>
  );
}
