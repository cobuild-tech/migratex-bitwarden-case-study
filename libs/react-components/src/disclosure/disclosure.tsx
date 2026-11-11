import { HTMLAttributes, ReactNode, useId, useState } from "react";

import { cx } from "../shared/cx";

export type DisclosureState = { open: boolean; setOpen: (open: boolean) => void; id: string };

export function useDisclosure(defaultOpen = false): DisclosureState {
  const [open, setOpen] = useState(defaultOpen);
  return { open, setOpen, id: `bit-disclosure-${useId().replace(/:/g, "")}` };
}

export function Disclosure({
  state,
  children,
  className,
  ...rest
}: HTMLAttributes<HTMLElement> & { state: DisclosureState; children: ReactNode }) {
  return (
    <bit-disclosure {...rest} id={state.id} className={cx(className, !state.open && "tw-hidden")}>
      {children}
    </bit-disclosure>
  );
}

export function disclosureTriggerProps(state: DisclosureState) {
  return {
    "aria-expanded": state.open,
    "aria-controls": state.id,
    onClick: () => state.setOpen(!state.open),
  };
}
