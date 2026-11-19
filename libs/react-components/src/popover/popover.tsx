import {
  cloneElement,
  createContext,
  MouseEvent as ReactMouseEvent,
  ReactElement,
  ReactNode,
  Ref,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { useI18n } from "@bitwarden/react-core";

import { FocusTrap } from "../a11y/focus-trap";
import { IconButton } from "../icon-button/icon-button";
import { ConnectedOverlay, OverlayHandle } from "../overlay/overlay";
import { cx } from "../shared/cx";
import "../shared/host-elements";
import { useMergeRefs } from "../shared/merge-refs";
import { Typography } from "../typography/typography";

import { defaultPopoverPositions, PopoverPositionIdentifier } from "./default-positions";
import { spotlight } from "./spotlight";

/** The open popover's `close()`, for content rendered inside it. */
const PopoverContext = createContext<{ close: () => void } | null>(null);

export function usePopoverClose(): (() => void) | null {
  return useContext(PopoverContext)?.close ?? null;
}

type PopoverBaseProps = {
  accessibleName: string;
  className?: string;
  children?: ReactNode;
};

/** `<bit-popover-base>`: the shared popover frame and arrow. Internal to the CL. */
function PopoverBase({ accessibleName, className, children }: PopoverBaseProps) {
  return (
    <bit-popover-base className={className}>
      <FocusTrap autoCapture>
        <section
          className="tw-relative"
          role="dialog"
          aria-modal="true"
          aria-label={accessibleName}
        >
          <div className="tw-overflow-hidden tw-rounded-xl tw-shadow-md tw-border tw-border-border-base">
            <div className="tw-relative tw-z-20 tw-max-w-[22.5rem] tw-break-words tw-bg-bg-primary tw-text-fg-body">
              {children}
            </div>
          </div>
          <div className="bit-popover-arrow"></div>
        </section>
      </FocusTrap>
    </bit-popover-base>
  );
}

/** `<bit-popover-header>`: media above a popover's title. */
export function PopoverHeader({ media }: { /** `[slot=media]` */ media?: ReactNode }) {
  return (
    <bit-popover-header>
      <div className="tw-p-2 tw-pb-0">
        <div className="tw-overflow-hidden tw-rounded-lg [img]:tw-w-full">{media}</div>
      </div>
    </bit-popover-header>
  );
}

/** `<bit-popover-footer>` */
export function PopoverFooter({
  className,
  children,
}: {
  /** Classes on the host, as Angular templates set them on `<bit-popover-footer>`. */
  className?: string;
  children?: ReactNode;
}) {
  return <bit-popover-footer className={className}>{children}</bit-popover-footer>;
}

export type PopoverProps = {
  /** Shown in the header, and the dialog's accessible name. */
  title?: string;
  /** A {@link PopoverHeader}. Its presence changes the close button and title styles. */
  header?: ReactElement;
  /** A {@link PopoverFooter}. */
  footer?: ReactElement;
  /** `(closed)`: the close button was clicked. The popover closes either way. */
  onClosed?: () => void;
  children?: ReactNode;
};

/**
 * `<bit-popover>`: contextual content in an overlay. Pass it to {@link PopoverTrigger} or
 * {@link PopoverAnchor}; it renders only while open.
 */
export function Popover({ title = "", header, footer, onClosed, children }: PopoverProps) {
  const { t } = useI18n();
  const ctx = useContext(PopoverContext);
  if (!ctx) {
    return null;
  }

  return (
    <PopoverBase accessibleName={title}>
      {header}
      <div className="tw-p-6">
        <div className="tw-absolute tw-top-3 tw-right-3">
          <IconButton
            type="button"
            icon="bwi-close"
            buttonType={header ? "secondary" : "primaryGhost"}
            label={t("close")}
            onClick={() => {
              onClosed?.();
              ctx.close();
            }}
            size="small"
          />
        </div>
        <div className="tw-flex tw-flex-col tw-gap-6">
          <div className="tw-flex tw-flex-col tw-gap-3">
            <Typography
              as="h2"
              variant="h4"
              className={cx(header ? "" : "tw-pe-7", "tw-text-fg-heading", "!tw-mb-0")}
            >
              {title}
            </Typography>
            <Typography variant="body2" className="tw-text-fg-body">
              {children}
            </Typography>
          </div>
          {footer}
        </div>
      </div>
    </PopoverBase>
  );
}

export type PopoverPanelProps = {
  /** Screen-reader name for the popover dialog. */
  accessibleName: string;
  /** `default` is 24px, `compact` is 16px. */
  padding?: "default" | "compact";
  children?: ReactNode;
};

/** `<bit-popover-panel>`: the minimal popover the overflow lists use. Internal to the CL. */
export function PopoverPanel({ accessibleName, padding = "default", children }: PopoverPanelProps) {
  const ctx = useContext(PopoverContext);
  if (!ctx) {
    return null;
  }
  return (
    <PopoverBase
      accessibleName={accessibleName}
      className="has-[:focus-visible]:tw-outline tw-outline-border-focus tw-outline-2 tw-outline-offset-2 tw-rounded-xl"
    >
      <div
        className={cx(
          "[outline:none] tw-overflow-auto tw-max-h-[25rem]",
          padding === "default" && "tw-p-6",
          padding === "compact" && "tw-p-4",
        )}
        tabIndex={0}
        {...{ cdkfocusinitial: "" }}
      >
        {children}
      </div>
    </PopoverBase>
  );
}

/** Finite animations running on the element or its ancestors, e.g. a dialog sliding in. */
function runningAnimations(element: HTMLElement): Animation[] {
  // `getAnimations` is missing in jsdom
  return (document.getAnimations?.() ?? []).filter((animation) => {
    const effect = animation.effect as KeyframeEffect | null;
    return effect?.target?.contains(element) && effect.getComputedTiming().endTime !== Infinity;
  });
}

export type PopoverOptions = {
  /** Preferred position, e.g. "below-center". */
  position?: PopoverPositionIdentifier;
  /** Dim everything except the anchor. */
  spotlight?: boolean;
  /** Whether clicking the backdrop closes the popover. Defaults to true. */
  closeOnBackdropClick?: boolean;
};

/**
 * `PopoverService.open()` as a hook: while `open`, shows `popover` attached to `anchor` once the
 * anchor has rendered and finished animating in. `onClose` runs for the close button, Escape, and
 * a backdrop click (the latter two not with a spotlight).
 */
export function usePopover(
  anchor: HTMLElement | null,
  popover: ReactElement,
  open: boolean,
  onClose: () => void,
  { position, spotlight: withSpotlight = false, closeOnBackdropClick = true }: PopoverOptions = {},
): ReactNode {
  const [waitedFor, setWaitedFor] = useState<HTMLElement | null>(null);
  const overlay = useRef<OverlayHandle | null>(null);
  const latestClose = useRef(onClose);
  useEffect(() => {
    latestClose.current = onClose;
  });

  // Measuring an anchor mid-animation would pin the popover to where it started, so an animating
  // anchor counts as settled only once its animations finish.
  const element = open ? anchor : null;
  const animating = element != null && runningAnimations(element).length > 0;
  const settled = element != null && (!animating || waitedFor === element) ? element : null;
  useEffect(() => {
    if (!element || !animating) {
      return;
    }
    let current = true;
    void Promise.allSettled(runningAnimations(element).map((a) => a.finished)).then(() => {
      if (current) {
        setWaitedFor(element);
      }
    });
    return () => {
      current = false;
    };
  }, [element, animating]);

  const preferred = defaultPopoverPositions.find((p) => p.id === position);
  const positions = preferred ? [preferred, ...defaultPopoverPositions] : defaultPopoverPositions;

  return (
    <>
      {/* Before the overlay, so the ring shows first and the popover stacks above it. */}
      {settled && withSpotlight && (
        <SpotlightOn target={settled} onClose={onClose} overlay={overlay} />
      )}
      <ConnectedOverlay
        ref={overlay}
        origin={
          settled ? (withSpotlight ? () => spotlight.overlayElement ?? settled : settled) : null
        }
        positions={positions}
        push
        locked
        hasBackdrop={!withSpotlight}
        backdropClass={["cdk-overlay-transparent-backdrop"]}
        onBackdropClick={() => {
          if (!withSpotlight && closeOnBackdropClick) {
            latestClose.current();
          }
        }}
        onKeydown={(event) => {
          if (event.key === "Escape" && !withSpotlight) {
            // Keeps Escape from also closing a parent, like a dialog or the extension window
            if (!(event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)) {
              event.preventDefault();
            }
            latestClose.current();
          }
        }}
      >
        <PopoverContext.Provider value={{ close: onClose }}>{popover}</PopoverContext.Provider>
      </ConnectedOverlay>
    </>
  );
}

/** Shows the spotlight on `target` while mounted, the spotlight half of `PopoverService.attach`. */
function SpotlightOn({
  target,
  onClose,
  overlay,
}: {
  target: HTMLElement;
  onClose: () => void;
  overlay: { current: OverlayHandle | null };
}): null {
  const latestClose = useRef(onClose);
  useLayoutEffect(() => {
    latestClose.current = onClose;
  });
  useLayoutEffect(() => {
    const registration = { close: () => latestClose.current() };
    spotlight.register(registration);
    spotlight.showSpotlight(target);
    const stopMoved = spotlight.onMoved(() => overlay.current?.updatePosition());
    return () => {
      stopMoved();
      spotlight.unregister(registration);
      spotlight.hideSpotlight();
    };
  }, [target, overlay]);
  return null;
}

type AnchorChild = ReactElement<{
  ref?: Ref<HTMLElement>;
  "aria-expanded"?: "true" | "false";
  onClick?: (event: ReactMouseEvent<HTMLElement>) => void;
}>;

export type PopoverAnchorProps = PopoverOptions & {
  /** A {@link Popover} or {@link PopoverPanel} element. */
  popover: ReactElement;
  /** `[(popoverOpen)]` */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * The empty host Angular leaves where the popover was declared, rendered after the anchor.
   * `null` when the caller renders it elsewhere (e.g. outside a flex row, where it would add a gap).
   */
  host?: "bit-popover" | "bit-popover-panel" | null;
  children: AnchorChild;
};

/** `[bitPopoverAnchorFor]`: a popover anchored to the child, opened and closed by `open`. */
export function PopoverAnchor({
  popover,
  open,
  onOpenChange,
  host = "bit-popover",
  children,
  ...options
}: PopoverAnchorProps) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const overlay = usePopover(anchor, popover, open, () => onOpenChange(false), options);
  const anchorRef = useMergeRefs(children.props.ref, setAnchor);
  return (
    <>
      {cloneElement(children, { ref: anchorRef })}
      {host === "bit-popover" && <bit-popover />}
      {host === "bit-popover-panel" && <bit-popover-panel />}
      {overlay}
    </>
  );
}

export type PopoverTriggerProps = PopoverOptions & {
  popover: ReactElement;
  host?: PopoverAnchorProps["host"];
  /** Controlled open state; omit to let the trigger manage it. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: AnchorChild;
};

/** `[bitPopoverTriggerFor]`: toggles the popover on click and sets `aria-expanded`. */
export function PopoverTrigger({
  popover,
  open: controlledOpen,
  onOpenChange,
  children,
  ...options
}: PopoverTriggerProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const open = controlledOpen ?? uncontrolledOpen;
  const setOpen = (value: boolean) => {
    setUncontrolledOpen(value);
    onOpenChange?.(value);
  };
  const child = children.props;
  return (
    <PopoverAnchor popover={popover} open={open} onOpenChange={setOpen} {...options}>
      {cloneElement(children, {
        "aria-expanded": open ? "true" : "false",
        onClick: (event: ReactMouseEvent<HTMLElement>) => {
          child.onClick?.(event);
          setOpen(!open);
        },
      })}
    </PopoverAnchor>
  );
}
