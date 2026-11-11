import { KeyboardEvent, useCallback, useEffect, useId, useRef, useState } from "react";

import { useI18n } from "@bitwarden/react-core";

import { Chip } from "../chips/chip";
import { useFormField } from "../form-field/form-field-context";
import { Icon } from "../icon/icon";
import { IconTile } from "../icon-tile/icon-tile";
import type { IconTileOptions } from "../icon-tile/icon-tile-options";
import { ConnectedOverlay } from "../overlay/overlay";
import type { HostAttributes } from "../shared/host-elements";
import type { BitwardenIcon } from "../shared/icon";
import { cx } from "../shared/cx";
import { Spinner } from "../spinner/spinner";

export type SelectItemView = {
  id: string;
  listName: string;
  labelName: string;
  icon?: BitwardenIcon | string;
  iconTile?: IconTileOptions;
  parentGrouping?: string;
};

const emptySelection: SelectItemView[] = [];

export type MultiSelectProps = Omit<HostAttributes, "onChange" | "onBlur" | "defaultValue"> & {
  baseItems: SelectItemView[];
  value?: SelectItemView[] | null;
  defaultValue?: SelectItemView[] | null;
  onChange?: (items: SelectItemView[]) => void;
  onBlur?: () => void;
  onItemsConfirmed?: (items: SelectItemView[]) => void;
  onBaseItemsChange?: (items: SelectItemView[]) => void;
  removeSelectedItems?: boolean;
  placeholder?: string;
  loading?: boolean;
  disabled?: boolean;
  required?: boolean;
  className?: string;
};

const positions = [
  { originX: "start", originY: "bottom", overlayX: "start", overlayY: "top", offsetY: 2 },
  { originX: "start", originY: "top", overlayX: "start", overlayY: "bottom", offsetY: -1 },
] as const;

const unmodified = (event: KeyboardEvent) =>
  !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;

/** `<bit-multi-select>`: grouped, searchable selection confirmed when the dropdown closes. */
export function MultiSelect({
  baseItems,
  value,
  defaultValue = null,
  onChange,
  onBlur,
  onItemsConfirmed,
  onBaseItemsChange,
  removeSelectedItems = false,
  placeholder,
  loading = false,
  disabled = false,
  required = false,
  className,
  ...rest
}: MultiSelectProps) {
  const { t } = useI18n();
  const field = useFormField();
  const reactId = useId().replaceAll(":", "");
  const hostId = field?.id ?? `bit-multi-select-${reactId}`;
  const inputId = `${hostId}-search`;
  const listId = `${hostId}-listbox`;
  const hostRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const controlled = value !== undefined;
  const [internal, setInternal] = useState<SelectItemView[] | null>(defaultValue);
  const setHostRef = useCallback((element: HTMLElement | null) => {
    hostRef.current = element;
    setHost(element);
  }, []);
  const selected = controlled ? (value ?? emptySelection) : (internal ?? emptySelection);
  const [draft, setDraft] = useState(selected);
  const [lastSelected, setLastSelected] = useState(selected);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [active, setActive] = useState(0);
  const effectivePlaceholder = placeholder ?? t("multiSelectPlaceholder");
  const filtered = baseItems.filter((item) =>
    item.listName.toLocaleLowerCase().includes(search.toLocaleLowerCase()),
  );

  if (selected !== lastSelected) {
    setLastSelected(selected);
    setDraft(selected);
  }
  useEffect(() => {
    field?.setLabelForId(inputId);
    return () => field?.setLabelForId(undefined);
  }, [field, inputId]);

  const update = (items: SelectItemView[]) => {
    setDraft(items);
    if (!controlled) setInternal(items);
    onChange?.(items);
  };
  const close = () => {
    if (!open) return;
    setOpen(false);
    setSearch("");
    if (draft.length === 0) return;
    onItemsConfirmed?.(draft);
    if (removeSelectedItems) {
      const ids = new Set(draft.map((item) => item.id));
      onBaseItemsChange?.(baseItems.filter((item) => !ids.has(item.id)));
      setDraft([]);
      if (!controlled) setInternal(null);
    }
  };
  useEffect(() => {
    if (!open) return;
    const onMouseDown = (event: MouseEvent) => {
      const target = event.composedPath()[0] as Node;
      if (!host?.contains(target) && !listRef.current?.contains(target)) close();
    };
    document.addEventListener("mousedown", onMouseDown, true);
    return () => document.removeEventListener("mousedown", onMouseDown, true);
  });
  const toggle = (item: SelectItemView) => {
    const exists = draft.some((selectedItem) => selectedItem.id === item.id);
    update(exists ? draft.filter((selectedItem) => selectedItem.id !== item.id) : [...draft, item]);
    setSearch("");
    inputRef.current?.focus();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!open && event.key === "Enter" && unmodified(event)) {
      event.preventDefault();
      return;
    }
    if (open && event.key === "Escape" && unmodified(event)) {
      event.preventDefault();
      event.stopPropagation();
      // Preserve Angular's quirk: clear the internal selection without notifying the form control.
      setDraft([]);
      setOpen(false);
      setSearch("");
      return;
    }
    if (event.key === "Backspace" && search === "" && draft.length > 0) {
      update(draft.slice(0, -1));
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open) {
        setActive(0);
        setOpen(true);
      } else {
        setActive((index) => Math.min(filtered.length - 1, index + 1));
      }
    } else if (event.key === "ArrowUp" && open) {
      event.preventDefault();
      setActive((index) => Math.max(0, index - 1));
    } else if (event.key === "Enter" && open && filtered[active]) {
      event.preventDefault();
      toggle(filtered[active]);
    } else if (event.key === "Tab" && open) {
      close();
    }
  };

  let lastGroup: string | undefined;
  return (
    <bit-multi-select
      {...rest}
      {...{ required: required || field?.required ? "" : undefined }}
      ref={setHostRef}
      id={hostId}
      className={cx(className, "tw-block tw-w-full tw-h-full")}
      onMouseDown={(event) => {
        rest.onMouseDown?.(event);
        if (
          !disabled &&
          !(event.target as Element).closest("[bit-chip-dismiss-button], [data-select-arrow]")
        ) {
          setOpen(true);
          inputRef.current?.focus();
        }
      }}
    >
      <div className="tw-flex tw-size-full tw-min-h-8 tw-flex-wrap tw-items-center tw-gap-1 tw-px-3 tw-py-[3px]">
        {draft.map((item) => (
          <Chip
            key={item.id}
            size="small"
            className="tw-me-1"
            label={item.labelName}
            startIcon={item.icon as BitwardenIcon | undefined}
            disabled={disabled}
            onDismiss={() => toggle(item)}
          />
        ))}
        <input
          ref={inputRef}
          id={inputId}
          role="combobox"
          type="text"
          autoComplete="off"
          aria-expanded={open}
          aria-controls={listId}
          aria-describedby={field?.ariaDescribedBy}
          placeholder={draft.length ? undefined : effectivePlaceholder}
          disabled={disabled}
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setActive(0);
            setOpen(true);
          }}
          onBlur={() => onBlur?.()}
          onKeyDown={onKeyDown}
          className="tw-min-w-20 tw-flex-1 tw-bg-transparent tw-border-0 tw-outline-none tw-text-fg-heading"
        />
        {draft.length > 0 && !disabled && (
          <button
            type="button"
            aria-label={t("multiSelectClearAll")}
            title={t("multiSelectClearAll")}
            onMouseDown={(event) => {
              event.preventDefault();
              event.stopPropagation();
            }}
            onClick={() => {
              update([]);
              inputRef.current?.focus();
            }}
            className="tw-flex tw-size-6 tw-min-w-6 tw-items-center tw-justify-center tw-rounded-full tw-border-2 tw-border-transparent hover:tw-border-fg-heading focus-visible:tw-border-fg-heading tw-bg-transparent"
          >
            <Icon name="bwi-close" />
          </button>
        )}
        {loading ? (
          <Spinner size="sm" />
        ) : (
          <span
            data-select-arrow=""
            aria-hidden="true"
            onMouseDown={(event) => {
              event.preventDefault();
              event.stopPropagation();
              if (!disabled) {
                setOpen((value) => !value);
                inputRef.current?.focus();
              }
            }}
            className={cx(
              "tw-size-2 tw-border-2 tw-border-t-0 tw-border-s-0 tw-border-fg-heading",
              open ? "tw-rotate-[225deg]" : "tw-rotate-45",
            )}
          />
        )}
      </div>
      <ConnectedOverlay
        origin={open ? host : null}
        positions={[...positions]}
        width={host?.getBoundingClientRect().width}
        panelClass="bit-react-select-pane"
      >
        <div
          ref={listRef}
          id={listId}
          role="listbox"
          aria-multiselectable="true"
          className="tw-z-[2050] tw-max-h-72 tw-overflow-auto tw-rounded-lg tw-border tw-border-border-light tw-bg-bg-primary tw-p-2 tw-shadow-lg"
        >
          {loading ? (
            <div className="tw-p-2">{t("multiSelectLoading")}</div>
          ) : filtered.length === 0 ? (
            <div className="tw-p-2">{t("multiSelectNotFound")}</div>
          ) : (
            filtered.map((item, index) => {
              const groupChanged = item.parentGrouping != null && item.parentGrouping !== lastGroup;
              lastGroup = item.parentGrouping;
              const isSelected = draft.some((selectedItem) => selectedItem.id === item.id);
              return (
                <div key={item.id}>
                  {groupChanged && (
                    <div className="tw-select-none tw-px-2 tw-py-2 tw-font-medium tw-text-fg-body-subtle">
                      {item.parentGrouping}
                    </div>
                  )}
                  <div
                    role="option"
                    aria-selected={isSelected}
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseEnter={() => setActive(index)}
                    onClick={() => toggle(item)}
                    className={cx(
                      "tw-mt-1 first:tw-mt-0 tw-flex tw-cursor-pointer tw-items-center tw-rounded-lg tw-p-2 tw-font-medium",
                      (isSelected || active === index) && "tw-bg-bg-brand-softer",
                    )}
                  >
                    <div className="tw-w-7 tw-flex-none">
                      {isSelected && <Icon name="bwi-check" aria-hidden="true" />}
                    </div>
                    <div className="tw-me-2 tw-flex-initial">
                      {item.iconTile ? (
                        <IconTile
                          className="!tw-flex"
                          icon={item.iconTile.icon}
                          variant={item.iconTile.variant ?? "primary"}
                          color={item.iconTile.color}
                          emphasis={item.iconTile.emphasis ?? "subtle"}
                          size="xs"
                        />
                      ) : item.icon ? (
                        <Icon name={item.icon as BitwardenIcon} fixedWidth aria-hidden="true" />
                      ) : null}
                    </div>
                    <div className="tw-flex-1" title={item.listName}>
                      {item.listName}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </ConnectedOverlay>
    </bit-multi-select>
  );
}
