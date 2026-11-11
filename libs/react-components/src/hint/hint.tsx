import { ReactNode, useContext, useLayoutEffect, useState } from "react";

import { HintIdContext } from "../form-field/form-field-context";

import { HostAttributes } from "../shared/host-elements";
import { cx } from "../shared/cx";

// Increments for each instance, like the Angular directive's ids.
let nextId = 0;

export type HintProps = HostAttributes & {
  className?: string;
  children?: ReactNode;
};

export function Hint({ className, children, ...rest }: HintProps) {
  const [generatedId] = useState(() => `bit-hint-${nextId++}`);
  // The field, card or group around the hint points `aria-describedby` at it, as Angular's
  // `contentChild(BitHintDirective)` does. Not cleared on unmount: a field hides its hint while
  // it shows an error, and Angular's query still finds the (unprojected) hint then.
  const registerHint = useContext(HintIdContext);
  useLayoutEffect(() => {
    registerHint?.(generatedId);
  }, [registerHint, generatedId]);
  return (
    <bit-hint
      {...rest}
      // Always the generated id, as the Angular `@HostBinding() id` overwrites a static one.
      id={generatedId}
      className={cx(className, "tw-text-muted tw-font-normal tw-inline-block tw-mt-1 tw-text-xs")}
    >
      {children}
    </bit-hint>
  );
}

/** Wraps a plain-text `hint` prop in `<Hint>`, as the Angular templates always project `<bit-hint>`. */
export function asHint(hint: ReactNode): ReactNode {
  return typeof hint === "string" || typeof hint === "number" ? <Hint>{hint}</Hint> : hint;
}
