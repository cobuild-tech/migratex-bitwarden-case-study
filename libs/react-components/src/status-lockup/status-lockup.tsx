import { ReactNode, useEffect, useRef, useState } from "react";

import { HostAttributes } from "../shared/host-elements";
import { cx } from "../shared/cx";
import { Typography } from "../typography/typography";

/** `BREAKPOINTS.md` from the CL's responsive utils, which can't be imported without Angular. */
const MD_BREAKPOINT = 768;

export type StatusLockupProps = HostAttributes & {
  /** `base` scales down to `small` while its container is narrower than `md`. */
  size?: "base" | "small";
  graphic?: ReactNode;
  title?: ReactNode;
  description?: ReactNode;
  button?: ReactNode;
};

/** The nearest ancestor with a box of its own; `display: contents` ancestors always measure 0. */
function measurableContainer(host: HTMLElement): HTMLElement | null {
  let container = host.parentElement;
  while (container != null && getComputedStyle(container).display === "contents") {
    container = container.parentElement;
  }
  return container;
}

/** A centered illustration, heading, body text and optional call to action. */
export function StatusLockup({
  size = "base",
  graphic,
  title,
  description,
  button,
  ...rest
}: StatusLockupProps) {
  const host = useRef<HTMLElement>(null);
  const [containerIsNarrow, setContainerIsNarrow] = useState(false);

  // Measured off the parent, not with a container query: consumers often make the lockup a flex
  // item, which shrinks to fit its content. Runs after the first render, like `afterNextRender`.
  useEffect(() => {
    const container = host.current && measurableContainer(host.current);
    if (container == null) {
      return;
    }
    const update = () =>
      setContainerIsNarrow(container.getBoundingClientRect().width < MD_BREAKPOINT);
    update();
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(update);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  const effectiveSize = size === "small" || containerIsNarrow ? "small" : "base";

  return (
    <bit-status-lockup {...rest} ref={host}>
      <div className="tw-mx-auto tw-flex tw-flex-col tw-items-center tw-justify-center tw-p-6">
        <div
          className={cx(
            "tw-flex tw-flex-col tw-gap-6 tw-items-center tw-w-full",
            effectiveSize === "base" && "tw-max-w-[600px]",
            effectiveSize === "small" && "tw-max-w-[480px]",
          )}
        >
          <div className="tw-flex tw-items-center tw-justify-center [&_bit-svg]:tw-size-20 empty:tw-hidden">
            {graphic}
          </div>
          <div className="tw-flex tw-flex-col tw-gap-2 tw-w-full">
            <h3
              className={cx(
                "tw-font-medium tw-text-center !tw-mb-0 tw-text-fg-heading tw-break-words",
                effectiveSize === "base" && "tw-text-base",
                effectiveSize === "small" && "tw-text-sm",
              )}
            >
              {title}
            </h3>
            <Typography
              variant="body2"
              className="tw-text-center empty:tw-hidden tw-text-fg-body tw-break-words"
            >
              {description}
            </Typography>
          </div>
          <div className="tw-space-x-2 empty:tw-hidden">{button}</div>
        </div>
      </div>
    </bit-status-lockup>
  );
}
