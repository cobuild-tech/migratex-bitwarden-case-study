import { ReactNode } from "react";

import { HostAttributes } from "../shared/host-elements";

/** Limits its content to the `4xl` max width (56rem). */
export function Container({
  className,
  children,
  ...rest
}: HostAttributes & { children?: ReactNode }) {
  return (
    <bit-container {...rest} className={className}>
      <div className="tw-max-w-4xl">{children}</div>
    </bit-container>
  );
}
