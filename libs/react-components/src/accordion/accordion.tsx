import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";

import { Icon } from "../icon/icon";
import { IconTile } from "../icon-tile/icon-tile";
import type { BitwardenIcon } from "../shared/icon";
import { cx } from "../shared/cx";

export type AccordionSize = "sm" | "default";
export type AccordionVariant = "default" | "subtle";
export type AccordionHeight = "constrained" | "auto";

type GroupValue = {
  singleSelect: boolean;
  variant: AccordionVariant;
  active: string | null;
  open: (id: string) => void;
  register: (id: string, close: () => void) => () => void;
};
const AccordionGroupContext = createContext<GroupValue | null>(null);

export function AccordionGroup({
  children,
  singleSelect = false,
  variant = "default",
}: {
  children: ReactNode;
  singleSelect?: boolean;
  variant?: AccordionVariant;
}) {
  const [active, setActive] = useState<string | null>(null);
  const closers = useRef(new Map<string, () => void>());
  const open = useCallback(
    (id: string) => {
      if (singleSelect) closers.current.get(active ?? "")?.();
      setActive(id);
    },
    [active, singleSelect],
  );
  const register = useCallback((id: string, close: () => void) => {
    closers.current.set(id, close);
    return () => {
      closers.current.delete(id);
    };
  }, []);
  const value = useMemo(
    () => ({ singleSelect, variant, active, open, register }),
    [singleSelect, variant, active, open, register],
  );
  return (
    <bit-accordion-group>
      <AccordionGroupContext.Provider value={value}>{children}</AccordionGroupContext.Provider>
    </bit-accordion-group>
  );
}

export type AccordionProps = {
  title: string;
  subtitle?: string;
  children: ReactNode;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  startIcon?: BitwardenIcon;
  end?: ReactNode;
  disabled?: boolean;
  size?: AccordionSize;
  variant?: AccordionVariant;
  height?: AccordionHeight;
  className?: string;
};

export function Accordion({
  title,
  subtitle,
  children,
  open,
  defaultOpen = false,
  onOpenChange,
  startIcon,
  end,
  disabled = false,
  size = "default",
  variant = "default",
  height = "constrained",
  className,
}: AccordionProps) {
  const group = useContext(AccordionGroupContext);
  const id = `bit-accordion-${useId().replace(/:/g, "")}`;
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const requestedOpen = open ?? internalOpen;
  const isOpen =
    requestedOpen && (!group?.singleSelect || group.active == null || group.active === id);
  const resolvedVariant = group?.variant ?? variant;
  useEffect(
    () =>
      group?.register(id, () => {
        if (open == null) setInternalOpen(false);
        onOpenChange?.(false);
      }),
    [group, id, onOpenChange, open],
  );
  useEffect(() => {
    if (group && requestedOpen && group.active == null) group.open(id);
  }, [group, id, requestedOpen]);
  const setOpen = (next: boolean) => {
    if (disabled) return;
    if (next) group?.open(id);
    if (open == null) setInternalOpen(next);
    onOpenChange?.(next);
  };
  return (
    <bit-accordion
      className={cx(
        "tw-block tw-border tw-border-solid tw-border-border-base tw-rounded-xl",
        className,
      )}
    >
      <button
        type="button"
        data-accordion-trigger
        id={`${id}-trigger`}
        disabled={disabled}
        aria-expanded={isOpen}
        aria-controls={`${id}-content`}
        onClick={() => setOpen(!isOpen)}
        className={cx(
          "tw-flex tw-items-center tw-gap-3 tw-w-full tw-border-0 tw-text-start tw-cursor-pointer tw-rounded-t-xl enabled:hover:tw-bg-bg-hover focus-visible:tw-outline-none focus-visible:tw-ring-2 focus-visible:tw-ring-inset focus-visible:tw-ring-border-focus disabled:tw-cursor-not-allowed",
          !isOpen && "tw-rounded-b-xl",
          resolvedVariant === "default" ? "tw-bg-bg-secondary" : "tw-bg-bg-primary",
          size === "sm" ? "tw-p-3" : "tw-p-4",
        )}
      >
        {startIcon && (
          <IconTile icon={startIcon} size={size === "sm" ? "base" : "lg"} variant="gray" />
        )}
        <div className="tw-flex tw-flex-col tw-flex-1 tw-min-w-0 tw-gap-1 tw-items-start">
          <span
            className={cx(
              "tw-font-medium tw-leading-6",
              size === "sm" ? "tw-text-base" : "tw-text-lg",
              disabled ? "tw-text-fg-inactive" : "tw-text-fg-heading",
            )}
          >
            {title}
          </span>
          {size === "default" && subtitle && (
            <span
              className={cx("tw-text-sm/5", disabled ? "tw-text-fg-inactive" : "tw-text-fg-body")}
            >
              {subtitle}
            </span>
          )}
        </div>
        {end}
        <Icon
          name={isOpen ? "bwi-angle-up" : "bwi-angle-down"}
          className="tw-text-xl tw-shrink-0"
        />
      </button>
      <div
        data-accordion-content
        id={`${id}-content`}
        role="region"
        aria-labelledby={`${id}-trigger`}
        aria-hidden={!isOpen}
        inert={!isOpen ? true : undefined}
        className={cx(
          "tw-grid tw-rounded-b-xl tw-overflow-hidden tw-transition-[grid-template-rows,padding] tw-duration-150",
          resolvedVariant === "subtle" &&
            isOpen &&
            "tw-border-0 tw-border-t tw-border-solid tw-border-border-base",
          isOpen ? "tw-grid-rows-[1fr] tw-py-4" : "tw-grid-rows-[0fr] tw-py-0",
        )}
      >
        <div
          className={cx(
            "tw-min-h-0 tw-px-4",
            height === "constrained" && "tw-max-h-80 tw-overflow-y-auto",
          )}
        >
          {children}
        </div>
      </div>
    </bit-accordion>
  );
}
