import { ReactNode, useState } from "react";

import { IconButton } from "@bitwarden/react-components";
import { useI18n } from "@bitwarden/react-core";

/** `sm-section`: a collapsible block; `summary` is Angular's `[slot=summary]`. */
export function SmSection({
  summary,
  defaultOpen = true,
  children,
}: {
  summary: ReactNode;
  defaultOpen?: boolean;
  children?: ReactNode;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(defaultOpen);
  // Angular: Math.random().toString(36).substring(2), fixed for the component's life.
  const [contentId] = useState(() => Math.random().toString(36).substring(2));
  return (
    <section>
      <header className="tw-flex tw-max-w-min tw-items-center tw-gap-2">
        <div>{summary}</div>
        <IconButton
          type="button"
          icon={open ? "bwi-angle-up" : "bwi-angle-down"}
          label={t("toggleVisibility")}
          aria-expanded={open}
          aria-controls={contentId}
          onClick={() => setOpen(!open)}
        />
      </header>
      {open && (
        <div id={contentId} className="tw-mt-4">
          {children}
        </div>
      )}
    </section>
  );
}
