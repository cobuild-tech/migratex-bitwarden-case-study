import {
  Children,
  cloneElement,
  createContext,
  CSSProperties,
  isValidElement,
  ReactElement,
  ReactNode,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { BerryProps } from "../berry/berry";
import { HostAttributes } from "../shared/host-elements";
import { cx } from "../shared/cx";

type ToggleGroupContextValue = {
  name: string;
  selected: unknown;
  select: (value: unknown) => void;
};

const ToggleGroupContext = createContext<ToggleGroupContextValue | null>(null);

let nextGroupId = 0;
let nextToggleId = 0;

export type ToggleGroupProps<TValue> = Omit<HostAttributes, "onChange"> & {
  /** The selected value. Uncontrolled (starting at the first toggle) when omitted. */
  selected?: TValue;
  onSelectedChange?: (value: TValue) => void;
  /** Fill the container; each toggle gets an equal share. */
  fullWidth?: boolean;
  /** Stay inline-grid at all breakpoints. */
  inline?: boolean;
  /** Accessible name (`aria-label`) for the group. */
  label?: string;
  className?: string;
  /** `Toggle` elements. */
  children?: ReactNode;
};

function toggleValues(children: ReactNode): unknown[] {
  return Children.toArray(children)
    .filter(isValidElement)
    .map((child) => (child as ReactElement<{ value: unknown }>).props.value);
}

/**
 * `<bit-toggle-group>`: a segmented control.
 *
 * Not yet ported: the responsive fallback to a `bit-select` dropdown when the container is too
 * narrow for the toggles. It arrives with the select in u07; until then the toggles always show.
 */
export function ToggleGroup<TValue = unknown>({
  selected: selectedProp,
  onSelectedChange,
  fullWidth,
  inline,
  label,
  className,
  style,
  children,
  ...rest
}: ToggleGroupProps<TValue>) {
  const [id] = useState(() => nextGroupId++);
  const name = `bit-toggle-group-${id}`;
  const values = toggleValues(children);
  const [ownSelected, setOwnSelected] = useState<TValue | undefined>(undefined);
  // afterRenderEffect: with nothing selected, the first toggle is selected (and reported).
  const first = values[0] as TValue | undefined;
  const bound = selectedProp !== undefined ? selectedProp : ownSelected;
  const selected = bound !== undefined ? bound : first;
  const needsDefault = bound === undefined && values.length > 0;
  useLayoutEffect(() => {
    if (needsDefault) {
      onSelectedChange?.(first as TValue);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsDefault, first]);

  const index = values.findIndex((v) => v === selected);
  const activeIndex = index < 0 ? 0 : index;
  const hasActiveToggle = index >= 0;

  const select = (value: unknown) => {
    setOwnSelected(value as TValue);
    onSelectedChange?.(value as TValue);
  };

  return (
    <ToggleGroupContext.Provider value={{ name, selected, select }}>
      <bit-toggle-group
        {...rest}
        role="radiogroup"
        aria-label={label}
        style={
          {
            ...style,
            "--toggle-count": values.length,
            "--active-toggle": activeIndex,
          } as CSSProperties
        }
        className={cx(
          className,
          "tw-gap-1 tw-auto-cols-fr tw-grid-flow-col tw-border tw-border-solid tw-rounded-2xl tw-border-border-base tw-p-1 tw-relative after:tw-content-[''] after:tw-rounded-xl after:tw-pointer-events-none after:tw-absolute after:tw-top-1 after:tw-left-1 after:tw-h-[calc(100%_-_theme(spacing.2))]",
          // Width accounts for left+right padding AND (count-1) grid gaps (tw-gap-1 = spacing.1 each).
          "after:tw-w-[calc((100%_-_var(--toggle-count)*theme(spacing.1)_-_theme(spacing.1))/var(--toggle-count,1))]",
          // Translate by (slot-width + one gap) per step: 100% = pill's own width, + spacing.1 = gap.
          "after:tw-translate-x-[calc(var(--active-toggle,0)*(100%_+_theme(spacing.1)))]",
          "after:tw-transition-transform after:tw-duration-[225ms] after:tw-rounded-xl after:tw-bg-bg-brand-stronger",
          hasActiveToggle ? "after:tw-opacity-100" : "after:tw-opacity-0",
          fullWidth
            ? "tw-grid tw-w-full [&>*]:tw-flex-1"
            : inline
              ? "tw-inline-grid"
              : "tw-grid md:tw-inline-grid",
        )}
      >
        {children}
      </bit-toggle-group>
    </ToggleGroupContext.Provider>
  );
}

export type ToggleProps<TValue> = HostAttributes & {
  value: TValue;
  /** `<bit-berry>`: its variant follows the toggle's selected state. */
  berry?: ReactElement<BerryProps>;
  className?: string;
  children?: ReactNode;
};

/** `<bit-toggle>`: one option of a `ToggleGroup`. */
export function Toggle<TValue>({
  value,
  berry,
  className,
  children,
  ...rest
}: ToggleProps<TValue>) {
  const group = useContext(ToggleGroupContext);
  const [id] = useState(() => `bit-toggle-${nextToggleId++}`);
  const labelContent = useRef<HTMLSpanElement>(null);
  const [labelTitle, setLabelTitle] = useState<string | null>(null);
  const selected = group?.selected === value;

  // afterNextRender: the label's rendered text becomes its aria-label.
  useLayoutEffect(() => {
    const text = labelContent.current?.innerText;
    if (text) {
      setLabelTitle(text);
    }
  }, []);

  const berryElement =
    berry && isValidElement(berry)
      ? cloneElement(berry, { variant: selected ? "contrast" : "primary" })
      : null;

  return (
    <bit-toggle
      {...rest}
      tabIndex={-1}
      className={cx(
        className,
        "tw-group/toggle tw-flex tw-min-w-16 tw-relative",
        selected && "bit-toggle--selected",
      )}
    >
      <input
        type="radio"
        id={id}
        name={group?.name}
        className="tw-peer/toggle-input tw-appearance-none tw-outline-none"
        checked={selected}
        onChange={() => group?.select(value)}
      />
      <label
        aria-label={labelTitle ?? undefined}
        htmlFor={id}
        className="tw-py-1.5 tw-px-3 tw-relative tw-h-full tw-w-full tw-flex tw-items-center tw-justify-center tw-gap-1.5 !tw-font-medium tw-leading-5 tw-transition tw-text-center tw-text-sm tw-rounded-xl tw-z-[2] tw-duration-[350ms] !tw-text-fg-body tw-cursor-pointer hover:tw-bg-bg-hover after:tw-content-[''] after:tw-w-px after:tw-h-[calc(100%_-_theme(spacing.2))] after:tw-absolute after:tw-right-[-2px] after:tw-top-[50%] after:tw-translate-x-[100%] after:tw-translate-y-[-50%] after:tw-bg-border-base after:tw-transition-opacity [bit-toggle:has(+_bit-toggle.bit-toggle--selected)_&]:after:tw-opacity-0 group-last-of-type/toggle:after:tw-opacity-0 peer-focus-visible/toggle-input:tw-outline-none peer-focus-visible/toggle-input:tw-ring peer-focus-visible/toggle-input:tw-ring-offset-1 peer-focus-visible/toggle-input:tw-ring-border-focus peer-focus-visible/toggle-input:tw-z-10 peer-focus-visible/toggle-input:tw-bg-bg-hover peer-checked/toggle-input:!tw-text-fg-contrast peer-checked/toggle-input:after:tw-opacity-[0]"
      >
        <span className="tw-whitespace-nowrap" ref={labelContent}>
          {children}
        </span>
        <span className="tw-shrink-0 [&_bit-berry]:tw-flex" hidden={!berryElement}>
          {berryElement}
        </span>
      </label>
    </bit-toggle>
  );
}
