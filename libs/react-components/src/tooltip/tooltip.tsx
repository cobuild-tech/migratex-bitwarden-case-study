import {
  cloneElement,
  createContext,
  useContext,
  FocusEvent,
  ReactElement,
  ReactNode,
  Ref,
  useEffect,
  useRef,
  useState,
} from "react";

import { ConnectedPosition } from "../overlay/connected-position";
import { ConnectedOverlay } from "../overlay/overlay";
import "../shared/host-elements";
import { useMergeRefs } from "../shared/merge-refs";

export const TOOLTIP_DELAY_MS = 800;

const ORIGIN_OFFSET_PX = 10;

export type TooltipPositionIdentifier =
  "right-center" | "left-center" | "below-center" | "above-center";

export interface TooltipPosition extends ConnectedPosition {
  id: TooltipPositionIdentifier;
}

/** Order matters: the first position that fits within the viewport wins. */
export const tooltipPositions: TooltipPosition[] = [
  {
    id: "right-center",
    offsetX: ORIGIN_OFFSET_PX,
    originX: "end",
    originY: "center",
    overlayX: "start",
    overlayY: "center",
    panelClass: ["bit-tooltip-right-center"],
  },
  {
    id: "left-center",
    offsetX: -ORIGIN_OFFSET_PX,
    originX: "start",
    originY: "center",
    overlayX: "end",
    overlayY: "center",
    panelClass: ["bit-tooltip-left-center"],
  },
  {
    id: "below-center",
    offsetY: ORIGIN_OFFSET_PX,
    originX: "center",
    originY: "bottom",
    overlayX: "center",
    overlayY: "top",
    panelClass: ["bit-tooltip-below-center"],
  },
  {
    id: "above-center",
    offsetY: -ORIGIN_OFFSET_PX,
    originX: "center",
    originY: "top",
    overlayX: "center",
    overlayY: "bottom",
    panelClass: ["bit-tooltip-above-center"],
  },
];

let nextId = 0;

/**
 * Set by a trigger directive on the same element, like `MenuTriggerForDirective` setting the host
 * tooltip's `suppressed` while its menu is open.
 */
export const TooltipSuppressedContext = createContext(false);

export type TooltipOptions = {
  /** `bitTooltip`: the text. Empty renders an empty overlay, as in Angular. */
  content: string;
  /** @default "above-center" */
  position?: TooltipPositionIdentifier;
  /** Add the tooltip's id to the trigger's `aria-describedby`. */
  addTooltipToDescribedby?: boolean;
  /** The trigger's own `aria-describedby`, which the tooltip's id is appended to. */
  describedBy?: string;
  /** While true, no tooltip shows and a visible one is torn down (e.g. while a menu is open). */
  suppressed?: boolean;
};

/**
 * The React counterpart of the `[bitTooltip]` directive. Spread `triggerProps` on the trigger and
 * render `tooltip` anywhere (it portals into the overlay container).
 *
 * Hover shows it after {@link TOOLTIP_DELAY_MS}; keyboard focus (`:focus-visible`) does too, mouse
 * focus doesn't. Leaving or blurring removes it at once.
 */
export function useTooltip({
  content,
  position = "above-center",
  addTooltipToDescribedby = false,
  describedBy,
  suppressed: suppressedOption = false,
}: TooltipOptions) {
  const suppressed = useContext(TooltipSuppressedContext) || suppressedOption;
  const [id] = useState(() => `bit-tooltip-${nextId++}`);
  const [trigger, setTrigger] = useState<HTMLElement | null>(null);
  const [attached, setAttached] = useState(false);
  const [visible, setVisible] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const clearShowTimeout = () => {
    if (timer.current !== undefined) {
      clearTimeout(timer.current);
      timer.current = undefined;
    }
  };

  const hide = () => {
    clearShowTimeout();
    setAttached(false);
    setVisible(false);
  };

  const show = () => {
    if (suppressed) {
      return;
    }
    clearShowTimeout();
    setAttached(true);
    timer.current = setTimeout(() => {
      setVisible(true);
      timer.current = undefined;
    }, TOOLTIP_DELAY_MS);
  };

  // `suppressed` flipping on tears a visible tooltip down.
  const [prevSuppressed, setPrevSuppressed] = useState(suppressed);
  if (suppressed !== prevSuppressed) {
    setPrevSuppressed(suppressed);
    if (suppressed) {
      setAttached(false);
      setVisible(false);
    }
  }
  useEffect(() => {
    if (suppressed) {
      clearShowTimeout();
    }
  }, [suppressed]);

  useEffect(() => clearShowTimeout, []);

  const onFocus = (event: FocusEvent<HTMLElement>) => {
    let focusVisible = false;
    try {
      focusVisible = (event.target as HTMLElement).matches(":focus-visible");
    } catch {
      // `:focus-visible` unsupported: treat as mouse focus.
    }
    if (focusVisible) {
      show();
    }
  };

  const ariaDescribedBy = addTooltipToDescribedby
    ? describedBy
      ? `${describedBy} ${id}`
      : id
    : describedBy;

  const positions = (() => {
    const chosen = tooltipPositions.find((p) => p.id === position);
    return chosen ? [chosen, ...tooltipPositions] : tooltipPositions;
  })();

  const tooltip: ReactNode = (
    <ConnectedOverlay origin={attached ? trigger : null} positions={positions} push>
      <bit-tooltip>
        {content ? (
          <div
            className="bit-tooltip-container"
            data-position={position}
            data-visible={visible ? "true" : "false"}
          >
            <div role="tooltip" className="bit-tooltip" id={id}>
              {content}
            </div>
          </div>
        ) : null}
      </bit-tooltip>
    </ConnectedOverlay>
  );

  return {
    id,
    visible,
    tooltip,
    triggerRef: setTrigger as (el: HTMLElement | null) => void,
    triggerProps: {
      onMouseEnter: show,
      onMouseLeave: hide,
      onFocus,
      onBlur: hide,
      "aria-describedby": ariaDescribedBy,
    },
  };
}

export type TooltipProps = Omit<TooltipOptions, "describedBy"> & {
  /** The trigger: one element that accepts a `ref` and the mouse/focus handlers. */
  children: ReactElement<{
    ref?: Ref<HTMLElement>;
    "aria-describedby"?: string;
    onMouseEnter?: (event: unknown) => void;
    onMouseLeave?: (event: unknown) => void;
    onFocus?: (event: FocusEvent<HTMLElement>) => void;
    onBlur?: (event: unknown) => void;
  }>;
};

/** `[bitTooltip]` on any element: `<Tooltip content="Copy"><button>…</button></Tooltip>`. */
export function Tooltip({ children, ...options }: TooltipProps) {
  const child = children.props;
  const { tooltip, triggerRef, triggerProps } = useTooltip({
    ...options,
    describedBy: child["aria-describedby"],
  });
  const mergedRef = useMergeRefs(child.ref, triggerRef);
  return (
    <>
      {cloneElement(children, {
        ref: mergedRef,
        "aria-describedby": triggerProps["aria-describedby"],
        onMouseEnter: (event: unknown) => {
          child.onMouseEnter?.(event);
          triggerProps.onMouseEnter();
        },
        onMouseLeave: (event: unknown) => {
          child.onMouseLeave?.(event);
          triggerProps.onMouseLeave();
        },
        onFocus: (event: FocusEvent<HTMLElement>) => {
          child.onFocus?.(event);
          triggerProps.onFocus(event);
        },
        onBlur: (event: unknown) => {
          child.onBlur?.(event);
          triggerProps.onBlur();
        },
      })}
      {tooltip}
    </>
  );
}
