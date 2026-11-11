import {
  Children,
  FocusEvent,
  isValidElement,
  KeyboardEvent,
  ReactElement,
  ReactNode,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";

import { useI18n } from "@bitwarden/react-core";

import { useFormField } from "../form-field/form-field-context";
import { Icon } from "../icon/icon";
import { IconTile } from "../icon-tile/icon-tile";
import type { IconTileOptions } from "../icon-tile/icon-tile-options";
import { ConnectedOverlay } from "../overlay/overlay";
import type { HostAttributes } from "../shared/host-elements";
import type { BitwardenIcon } from "../shared/icon";
import { cx } from "../shared/cx";
import { Typography } from "../typography/typography";

export interface SelectOptionValue<T> {
  icon?: BitwardenIcon;
  iconTile?: IconTileOptions;
  value: T | null;
  label?: string;
  description?: string;
  metaData?: string;
  disabled?: boolean;
}

export type SelectOptionProps<T> = SelectOptionValue<T>;

/** Declarative counterpart of `<bit-option>`; `Select` reads its props. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function SelectOption<T>(_props: SelectOptionProps<T>): null {
  return null;
}

const positions = [
  { originX: "start", originY: "bottom", overlayX: "start", overlayY: "top", offsetY: 2 },
  { originX: "start", originY: "top", overlayX: "start", overlayY: "bottom", offsetY: -1 },
] as const;

function hasModifier(event: KeyboardEvent) {
  return event.altKey || event.ctrlKey || event.metaKey || event.shiftKey;
}

function LeadingVisual<T>({
  option,
  disabled,
}: {
  option: SelectOptionValue<T>;
  disabled?: boolean;
}) {
  if (option.iconTile) {
    const variant = disabled ? "gray" : (option.iconTile.variant ?? "primary");
    return (
      <IconTile
        className="!tw-flex"
        icon={option.iconTile.icon}
        variant={variant}
        color={disabled ? undefined : option.iconTile.color}
        emphasis={option.iconTile.emphasis ?? "subtle"}
        size="xs"
      />
    );
  }
  return option.icon ? <Icon name={option.icon} fixedWidth /> : null;
}

function childOptions<T>(children: ReactNode): SelectOptionValue<T>[] {
  return Children.toArray(children).flatMap((child) =>
    isValidElement(child) && child.type === SelectOption
      ? [(child as ReactElement<SelectOptionProps<T>>).props]
      : [],
  );
}

export type SelectProps<T> = Omit<
  HostAttributes,
  "children" | "onChange" | "onBlur" | "defaultValue"
> & {
  items?: SelectOptionValue<T>[];
  children?: ReactNode;
  value?: T | null;
  defaultValue?: T | null;
  onChange?: (value: T | null | undefined) => void;
  onBlur?: () => void;
  onClosed?: () => void;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
};

/** Searchable, single-value `<bit-select>` with the Angular CL's option and close semantics. */
export function Select<T>({
  items,
  children,
  value,
  defaultValue,
  onChange,
  onBlur,
  onClosed,
  placeholder,
  disabled = false,
  required = false,
  className,
  ...rest
}: SelectProps<T>) {
  const { t } = useI18n();
  const field = useFormField();
  const reactId = useId().replaceAll(":", "");
  const hostId = field?.id ?? `bit-select-${reactId}`;
  const inputId = `${hostId}-search`;
  const listId = `${hostId}-listbox`;
  const hostRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [active, setActive] = useState(0);
  const [internalValue, setInternalValue] = useState<T | null | undefined>(defaultValue);
  const setHostRef = useCallback((element: HTMLElement | null) => {
    hostRef.current = element;
    setHost(element);
  }, []);
  const controlled = value !== undefined;
  const selectedValue = controlled ? value : internalValue;
  const declared = useMemo(() => childOptions<T>(children), [children]);
  const options = items ?? declared;
  const selected = options.find((item) => item.value === selectedValue);
  const effectivePlaceholder = placeholder ?? t("selectPlaceholder");
  const filtered = options.filter((item) =>
    (item.label ?? "").toLocaleLowerCase().includes(search.toLocaleLowerCase()),
  );
  const enabled = filtered.filter((item) => !item.disabled);
  const activeOption = enabled[Math.min(active, Math.max(enabled.length - 1, 0))];

  useEffect(() => {
    field?.setLabelForId(inputId);
    return () => field?.setLabelForId(undefined);
  }, [field, inputId]);

  const close = () => {
    if (!open) return;
    setOpen(false);
    setSearch("");
    onClosed?.();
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
  const choose = (option: SelectOptionValue<T>) => {
    if (option.disabled) return;
    if (!controlled) setInternalValue(option.value);
    onChange?.(option.value);
    close();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape" && open && !hasModifier(event)) {
      event.stopPropagation();
      event.preventDefault();
      close();
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open) {
        setActive(0);
        setOpen(true);
      } else {
        setActive((index) => Math.min(enabled.length - 1, index + 1));
      }
    } else if (event.key === "ArrowUp" && open) {
      event.preventDefault();
      setActive((index) => Math.max(0, index - 1));
    } else if ((event.key === "Enter" || event.key === " ") && !open) {
      event.preventDefault();
      setActive(0);
      setOpen(true);
    } else if (event.key === "Enter" && open && activeOption) {
      event.preventDefault();
      choose(activeOption);
    } else if (event.key === "Tab" && open) {
      close();
    }
  };
  const handleBlur = (event: FocusEvent<HTMLInputElement>) => {
    if (hostRef.current?.contains(event.relatedTarget as Node)) return;
    onBlur?.();
  };

  return (
    <bit-select
      {...rest}
      {...{
        required: required || field?.required ? "" : undefined,
        disabled: disabled ? "" : undefined,
      }}
      ref={setHostRef}
      id={hostId}
      // On the host, as Angular's `[attr.aria-label]` on `<ng-select>`: the search input keeps
      // its accessible name from the form-field label.
      aria-label={selected?.label ?? effectivePlaceholder}
      className={cx(className, "tw-block tw-w-full tw-h-full")}
      onMouseDown={(event) => {
        rest.onMouseDown?.(event);
        if (!disabled && !(event.target as Element).closest("[data-select-arrow]")) {
          setOpen(true);
          inputRef.current?.focus();
        }
      }}
    >
      <div className="tw-flex tw-size-full tw-min-h-8 tw-items-center tw-gap-2 tw-px-3">
        {!open && selected && <LeadingVisual option={selected} disabled={selected.disabled} />}
        {!open && selected && (
          <span
            className="tw-truncate tw-flex-1"
            title={selected.label}
            data-testid="bit-select-value"
          >
            {selected.label}
          </span>
        )}
        <input
          ref={inputRef}
          id={inputId}
          role="combobox"
          type="text"
          autoComplete="off"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={
            open && activeOption ? `${listId}-${options.indexOf(activeOption)}` : undefined
          }
          aria-describedby={field?.ariaDescribedBy}
          placeholder={selected ? undefined : effectivePlaceholder}
          disabled={disabled}
          value={open ? search : ""}
          onChange={(event) => {
            setSearch(event.target.value);
            setActive(0);
            setOpen(true);
          }}
          onBlur={handleBlur}
          onKeyDown={onKeyDown}
          className={cx(
            "tw-min-w-0 tw-flex-1 tw-bg-transparent tw-border-0 tw-outline-none tw-text-fg-heading",
            !open && selected && "tw-w-px tw-flex-none tw-opacity-0",
          )}
        />
        <span
          data-select-arrow=""
          onMouseDown={(event) => {
            event.preventDefault();
            event.stopPropagation();
            if (!disabled) {
              setOpen((value) => !value);
              inputRef.current?.focus();
            }
          }}
          aria-hidden="true"
          className={cx(
            "tw-size-2 tw-border-2 tw-border-t-0 tw-border-s-0 tw-border-fg-heading tw-transition-transform",
            open ? "tw-rotate-[225deg]" : "tw-rotate-45",
          )}
        />
      </div>
      <ConnectedOverlay
        origin={open ? host : null}
        positions={[...positions]}
        width={host?.getBoundingClientRect().width}
        panelClass="bit-react-select-pane"
        onKeydown={(event) => {
          if (
            event.key === "Escape" &&
            !event.altKey &&
            !event.ctrlKey &&
            !event.metaKey &&
            !event.shiftKey
          ) {
            event.stopPropagation();
            close();
          }
        }}
      >
        <div
          ref={listRef}
          id={listId}
          role="listbox"
          className="tw-z-[2050] tw-max-h-72 tw-overflow-auto tw-rounded-lg tw-border tw-border-border-light tw-bg-bg-primary tw-p-2 tw-shadow-lg"
        >
          {filtered.map((option) => {
            const index = options.indexOf(option);
            const isSelected = option === selected;
            const isActive = option === activeOption;
            return (
              <div
                id={`${listId}-${index}`}
                key={index}
                role="option"
                aria-selected={isSelected}
                aria-disabled={option.disabled || undefined}
                title={option.label}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => !option.disabled && setActive(enabled.indexOf(option))}
                onClick={() => choose(option)}
                className={cx(
                  "tw-mt-1 first:tw-mt-0 tw-flex tw-items-center tw-justify-between tw-rounded-lg tw-p-2 tw-font-medium",
                  (isSelected || isActive) && "tw-bg-bg-brand-softer",
                  option.disabled ? "tw-text-fg-inactive" : "tw-text-fg-body tw-cursor-pointer",
                )}
              >
                <div className="tw-flex tw-min-w-0 tw-flex-1 tw-items-center tw-gap-2">
                  <LeadingVisual option={option} disabled={option.disabled} />
                  <div className="tw-flex tw-min-w-0 tw-flex-col">
                    <Typography
                      as="div"
                      variant="body2"
                      className="tw-leading-5 tw-flex-1 tw-text-ellipsis tw-overflow-hidden"
                    >
                      {option.label}
                    </Typography>
                    {option.description && (
                      <Typography
                        as="div"
                        variant="helper"
                        className="tw-text-fg-body tw-font-normal tw-truncate"
                      >
                        {option.description}
                      </Typography>
                    )}
                  </div>
                </div>
                {option.metaData && <Typography variant="helper">{option.metaData}</Typography>}
              </div>
            );
          })}
        </div>
      </ConnectedOverlay>
    </bit-select>
  );
}
