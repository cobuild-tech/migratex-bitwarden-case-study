import { useCallback } from "react";

import { Button, Link, Popover, PopoverFooter, Typography } from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

import { CoachmarkStepId } from "../components/coachmark/coachmark-step";
import { CoachmarkService } from "../components/coachmark/coachmark.service";

import { NewCipherMenuCoachmark } from "./new-item-menu";
import { useSignalValue } from "./use-signal-value";

export type VaultCoachmarkProps = {
  /** `[stepId]` */
  stepId: CoachmarkStepId;
};

/**
 * React port of `CoachmarkComponent` (`vault-coachmark`): the popover content of one tour step.
 * The tour itself (`CoachmarkService`) stays Angular. Pass it to a `PopoverAnchor`, or use
 * {@link useCoachmarkAnchor}.
 */
export function VaultCoachmark({ stepId }: VaultCoachmarkProps) {
  const { t } = useI18n();
  const service = useService(CoachmarkService);
  const current = useSignalValue(service.currentStepNumber);
  const total = useSignalValue(service.totalSteps);
  const learnMoreUrl = service.getStepLearnMoreUrl(stepId);

  return (
    <Popover
      title={service.getStepTitle(stepId)}
      onClosed={() => void service.completeTour()}
      footer={
        <PopoverFooter className="tw-flex tw-w-full tw-items-center tw-justify-between">
          <Typography variant="body2" className="tw-text-muted">
            {t("coachmarkStepsIndicator", current, total)}
          </Typography>
          <div className="tw-flex tw-gap-2">
            {current > 1 && (
              <Button
                buttonType="secondary"
                type="button"
                onClick={(): void => void service.previousStep()}
              >
                {t("back")}
              </Button>
            )}
            <Button
              buttonType="primary"
              type="button"
              onClick={(): void => void service.nextStep()}
            >
              {current === total ? t("done") : t("next")}
            </Button>
          </div>
        </PopoverFooter>
      }
    >
      <Typography variant="body2" className="tw-mb-3 tw-text-fg-body">
        {service.getStepDescription(stepId)}
      </Typography>
      {learnMoreUrl && (
        <Link
          linkType="primary"
          href={learnMoreUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="tw-mb-3 tw-flex tw-items-center tw-gap-1"
        >
          {t("learnMore")}
          <i className="bwi bwi-external-link tw-text-sm" aria-hidden="true"></i>
        </Link>
      )}
    </Popover>
  );
}

/**
 * The `[bitPopoverAnchorFor]="coachmark.popover()" [popoverOpen]="activeStepId() === stepId"
 * [position]="getStepPosition(stepId)"` binding as `PopoverAnchor` props (also the shape
 * `NewCipherMenu` takes). The step opens and closes with the Angular tour.
 */
export function useCoachmarkAnchor(stepId: CoachmarkStepId): NewCipherMenuCoachmark {
  const service = useService(CoachmarkService);
  const active = useSignalValue(service.activeStepId);
  // Closing is driven by the tour (`completeTour` on the close button); nothing to sync back.
  const onOpenChange = useCallback(() => {}, []);
  return {
    open: active === stepId,
    popover: <VaultCoachmark stepId={stepId} />,
    onOpenChange,
    position: service.getStepPosition(stepId) as NewCipherMenuCoachmark["position"],
  };
}
