import { useEffect, useRef, useState } from "react";

import { LogService } from "@bitwarden/logging";
import { Badge } from "@bitwarden/react-components";
import { useService } from "@bitwarden/react-core";

import { OnboardingService } from "../onboarding/services/onboarding.service";

/** Angular `isDevMode()`: true outside production builds. */
const devMode = () => process.env.NODE_ENV !== "production";

const itemClass =
  "tw-block tw-w-full tw-cursor-pointer tw-border-none tw-bg-background tw-px-3 tw-py-1.5 tw-text-left !tw-text-main hover:tw-bg-hover-default";

export type DevMenuProps = {
  onBeginNewAdminWelcomeTour?: () => void;
  onBeginPostImportTour?: () => void;
  onImportData?: () => void;
  onBeginCoachmarksTour?: () => void;
};

/**
 * React port of `<dirt-dev-menu>`. Dev-only tooling (no i18n, as the Angular original): opened
 * with Shift+?, closed with Esc or an outside click, and only while in dev mode.
 */
export function DevMenu({
  onBeginNewAdminWelcomeTour,
  onBeginPostImportTour,
  onImportData,
  onBeginCoachmarksTour,
}: DevMenuProps) {
  const onboardingService = useService(OnboardingService);
  const logger = useService(LogService);
  const hostRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [postImportDialogAcked, setPostImportDialogAcked] = useState(false);
  const [newAdminWelcomeDialogAcked, setNewAdminWelcomeDialogAcked] = useState(false);
  const [coachmarksTourAcked, setCoachmarksTourAcked] = useState(false);
  const openRef = useRef(open);
  openRef.current = open;

  // ngOnInit: read the three acknowledgement flags in sequence.
  useEffect(() => {
    let active = true;
    void (async () => {
      const postImport = await onboardingService.isPostImportDialogAcknowledged();
      if (active) {
        setPostImportDialogAcked(postImport);
      }
      const welcome = await onboardingService.isNewAdminWelcomeDialogAcknowledged();
      if (active) {
        setNewAdminWelcomeDialogAcked(welcome);
      }
      const coachmarks = await onboardingService.isAICoachmarkTourCompleted();
      if (active) {
        setCoachmarksTourAcked(coachmarks);
      }
    })();
    return () => {
      active = false;
    };
  }, [onboardingService]);

  // @HostListener("document:keydown") / ("document:click")
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!devMode()) {
        return;
      }
      if (event.shiftKey && event.key === "?") {
        setOpen((value) => !value);
      } else if (event.key === "Escape") {
        setOpen(false);
      }
    };
    const onClick = (event: MouseEvent) => {
      if (!devMode()) {
        return;
      }
      if (openRef.current && !hostRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("click", onClick);
    };
  }, []);

  const emit = (handler?: () => void) => () => {
    setOpen(false);
    handler?.();
  };

  const run = (action: () => Promise<void>, errorMessage: string) => async () => {
    try {
      await action();
    } catch (error) {
      logger.error(errorMessage, error);
    }
  };

  const onResetPostImportDialogAck = run(async () => {
    await onboardingService.setPostImportDialogAcknowledged(false);
    setPostImportDialogAcked(false);
    logger.info("Reset Access Intelligence post import dialog acknowledged state.");
  }, "Failed to reset Access Intelligence post import dialog acknowledged state.");

  const onShowPostImportDialogAckState = run(async () => {
    const isAck = await onboardingService.isPostImportDialogAcknowledged();
    setPostImportDialogAcked(isAck);
    logger.info(`Access Intelligence post import dialog acknowledged state: ${isAck}.`);
  }, "Failed to get Access Intelligence post import dialog acknowledged state.");

  const onResetNewAdminWelcomeDialogAck = run(async () => {
    await onboardingService.setNewAdminWelcomeDialogAcknowledged(false);
    setNewAdminWelcomeDialogAcked(false);
    logger.info("Reset Access Intelligence new admin welcome dialog acknowledged state.");
  }, "Failed to reset Access Intelligence new admin welcome dialog acknowledged state.");

  const onShowNewAdminWelcomeDialogAckState = run(async () => {
    const isAck = await onboardingService.isNewAdminWelcomeDialogAcknowledged();
    setNewAdminWelcomeDialogAcked(isAck);
    logger.info(`Access Intelligence new admin welcome dialog acknowledged state: ${isAck}.`);
  }, "Failed to get Access Intelligence new admin welcome dialog acknowledged state.");

  const onResetCoachmarksTourAck = run(async () => {
    await onboardingService.setAICoachmarkTourCompleted(false);
    setCoachmarksTourAcked(false);
    logger.info("Reset Access Intelligence coachmarks tour acknowledged state.");
  }, "Failed to reset Access Intelligence coachmarks tour acknowledged state.");

  const onShowCoachmarksTourAckState = run(async () => {
    const isAck = await onboardingService.isAICoachmarkTourCompleted();
    setCoachmarksTourAcked(isAck);
    logger.info(`Access Intelligence coachmarks tour acknowledged state: ${isAck}.`);
  }, "Failed to get Access Intelligence coachmarks tour acknowledged state.");

  const item = (label: React.ReactNode, onClick: () => void) => (
    <div>
      <button type="button" className={itemClass} onClick={onClick}>
        {label}
      </button>
    </div>
  );

  const refreshBadge = (
    <Badge as="span" variant="secondary">
      Click to refresh
    </Badge>
  );

  return (
    <div ref={hostRef}>
      {open && (
        <div className="tw-fixed tw-top-16 tw-right-4 tw-z-50 tw-min-w-[180px] tw-overflow-hidden tw-rounded-lg tw-border tw-border-secondary-100 tw-bg-background tw-shadow-lg">
          <div className="tw-border-b tw-border-secondary-100 tw-bg-background-alt tw-px-3 tw-py-1.5">
            <span className="tw-text-[10px] tw-font-semibold tw-uppercase tw-tracking-widest tw-text-muted">
              Dev Tools
            </span>
          </div>
          {item("Import Data from Access Intelligence", emit(onImportData))}
          <hr />
          {item("Begin New Admin Welcome Tour", emit(onBeginNewAdminWelcomeTour))}
          {item("Undo New Admin Welcome Dialog Acknowledgement", onResetNewAdminWelcomeDialogAck)}
          {item(
            <>
              New Admin Welcome Acknowledged? {String(newAdminWelcomeDialogAcked)} {refreshBadge}
            </>,
            onShowNewAdminWelcomeDialogAckState,
          )}
          <hr />
          {item("Begin Post Import Tour", emit(onBeginPostImportTour))}
          {item("Undo Post Import Dialog Acknowledgement", onResetPostImportDialogAck)}
          {item(
            <>
              Post Import Dialog Acknowledged? {String(postImportDialogAcked)} {refreshBadge}
            </>,
            onShowPostImportDialogAckState,
          )}
          <hr />
          {item("Begin Coachmarks tour", emit(onBeginCoachmarksTour))}
          {item("Undo Coachmarks Tour Acknowledgement", onResetCoachmarksTourAck)}
          {item(
            <>
              Coachmarks Tour Acknowledged? {String(coachmarksTourAcked)} {refreshBadge}
            </>,
            onShowCoachmarksTourAckState,
          )}
          <hr />
          <div className="tw-border-t tw-border-secondary-100 tw-px-3 tw-py-1.5">
            <span className="tw-text-[10px] tw-text-muted">
              Press Esc or click outside to close
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
