import { LiveAnnouncer } from "@angular/cdk/a11y";
import { useEffect, useRef } from "react";

import { ScrollLayoutService } from "@bitwarden/components/layout/scroll-layout.service";
import { ProgressBar, Typography } from "@bitwarden/react-components";
import { useI18n, useParams, useQueryParams, useService } from "@bitwarden/react-core";

/** React port of `ImportShellProgressComponent` (`importer-shell-progress`). */

/**
 * Angular keeps one shell alive across every `/tools/import/**` navigation and announces and
 * scrolls to top on each URL change. Here each step is its own route, so the shell remounts per
 * step. A mount continues the previous shell's "life" when it comes from the very next router
 * navigation (Angular's `history.state.navigationId` is one higher), meaning the user navigated
 * straight from one import URL to another. Leaving the import area in between breaks the chain.
 */
let lastShellNavigationId: number | undefined;

function currentNavigationId(): number | undefined {
  const id = (globalThis.history?.state as { navigationId?: unknown } | null)?.navigationId;
  return typeof id === "number" ? id : undefined;
}

export function ImportShellProgress({ step }: { step: 1 | 2 }) {
  const { t } = useI18n();
  const heading = t(step === 2 ? "importData" : "importSourceBreadcrumb");
  const stepText = t("importSourceStepCount", step, 2);
  const liveAnnouncer = useService(LiveAnnouncer);
  const scrollLayout = useService(ScrollLayoutService);
  const params = useParams();
  const queryParams = useQueryParams();
  const urlKey = JSON.stringify([params, queryParams]);
  const announcedUrlKey = useRef<string | undefined>(undefined);

  useEffect(() => {
    const announce = (): void => void liveAnnouncer.announce(`${heading}, ${stepText}`, "polite");
    const scrollToTop = (): void =>
      scrollLayout.scrollableRef()?.nativeElement.scrollTo({ top: 0, behavior: "instant" });

    if (announcedUrlKey.current === urlKey) return;
    const arriving = announcedUrlKey.current === undefined;
    announcedUrlKey.current = urlKey;
    const navigationId = currentNavigationId();
    if (arriving) {
      // Arrival is always announced, as Angular's constructor does. A mount that comes from the
      // very next navigation is a URL change inside the import area, so it also scrolls to top.
      announce();
      if (
        navigationId != null &&
        lastShellNavigationId != null &&
        navigationId === lastShellNavigationId + 1
      ) {
        scrollToTop();
      }
    } else {
      // A URL change that reuses this shell (another vendor, a new `?source=`).
      announce();
      scrollToTop();
    }
    lastShellNavigationId = navigationId;
  }, [urlKey, heading, stepText, liveAnnouncer, scrollLayout]);
  return (
    <>
      <Typography as="h2" variant="h5" noMargin className="tw-mb-2 !tw-text-fg-heading">
        {heading}
      </Typography>
      <ProgressBar
        hideStartHint
        value={(step / 2) * 100}
        accessibleName={stepText}
        ariaValueText={stepText}
      />
      <Typography
        as="p"
        variant="helper"
        noMargin
        aria-hidden="true"
        className="tw-mt-1 tw-mb-4 tw-text-fg-body-subtle"
      >
        {stepText}
      </Typography>
    </>
  );
}
