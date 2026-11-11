import { createContext, ReactNode, useContext, useLayoutEffect, useRef, useState } from "react";

import { HostAttributes } from "../shared/host-elements";
import { cx } from "../shared/cx";

/** True inside `bit-form-control` (the inline checkbox/radio/switch row). */
export const InsideFormControlContext = createContext(false);

// Increments for each instance of this component
let nextId = 0;

export type LabelProps = HostAttributes & {
  className?: string;
  /** `[slot=end]` */
  end?: ReactNode;
  children?: ReactNode;
};

/**
 * `<bit-label>`. Its `title` is its own trimmed text, so a truncated label shows in full on hover.
 */
export function Label({ className, end, children, id, ...rest }: LabelProps) {
  const insideFormControl = useContext(InsideFormControlContext);
  const [generatedId] = useState(() => `bit-label-${nextId++}`);
  const ref = useRef<HTMLElement>(null);

  // Angular's `@HostBinding("title")` reads `textContent` on every change detection pass.
  useLayoutEffect(() => {
    ref.current?.setAttribute("title", ref.current.textContent?.trim() ?? "");
  });

  return (
    <bit-label
      {...rest}
      ref={ref}
      id={id ?? generatedId}
      className={cx(className, "tw-inline-flex tw-gap-1 tw-items-baseline tw-flex-row tw-min-w-0")}
    >
      {/* Only bit-form-control suppresses truncation, so its long labels wrap. */}
      <span className={cx(!insideFormControl && "tw-truncate")}>
        {children}
        {insideFormControl && end}
      </span>
      {!insideFormControl && end}
    </bit-label>
  );
}
