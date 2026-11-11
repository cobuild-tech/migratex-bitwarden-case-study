import { Fragment, useEffect, useState } from "react";

import { HostAttributes } from "../shared/host-elements";
import { cx } from "../shared/cx";

function detectInitialModifier(): "Command" | "Ctrl" {
  const nav = typeof navigator === "undefined" ? undefined : navigator;
  const isMac = nav?.platform?.startsWith("Mac") || /Macintosh/.test(nav?.userAgent ?? "");
  return isMac ? "Command" : "Ctrl";
}

/**
 * The platform modifier key ("Command" on Mac, "Ctrl" elsewhere). Seeded from `navigator`, then
 * refined one way: a Cmd chord proves Mac. A Ctrl chord proves nothing, since the macOS caret
 * bindings (Ctrl+A/E/K/D) fire while typing.
 */
export function useModifierKey(): "Command" | "Ctrl" {
  const [key, setKey] = useState(detectInitialModifier);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // The Windows key also reports as "Meta", so a bare modifier press is not evidence either.
      if (event.key === "Meta" || event.key === "Control") {
        return;
      }
      if (event.metaKey && !event.ctrlKey) {
        setKey("Command");
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);
  return key;
}

/** The modifier key's display glyph: "⌘" on Mac, "Ctrl" elsewhere. */
export function useModifierGlyph(): string {
  return useModifierKey() === "Command" ? "⌘" : "Ctrl";
}

export type KbdProps = HostAttributes & {
  /** Keys of the shortcut. `"modifier"` renders the platform modifier. */
  keys?: string[];
  className?: string;
};

export function Kbd({ keys = [], className, ...rest }: KbdProps) {
  const glyph = useModifierGlyph();
  return (
    <bit-kbd {...rest} className={cx(className, "tw-inline-flex tw-items-center tw-gap-1")}>
      {keys.map((k, i) => (
        <Fragment key={i}>
          {i > 0 && <span className="tw-text-xs tw-leading-none tw-text-fg-body-subtle">+</span>}
          <kbd className="tw-inline-flex tw-items-center tw-rounded tw-border tw-border-solid tw-border-border-base tw-bg-bg-primary tw-p-1 tw-font-mono tw-text-xs/4 tw-text-fg-body-subtle">
            {k === "modifier" ? glyph : k}
          </kbd>
        </Fragment>
      ))}
    </bit-kbd>
  );
}
