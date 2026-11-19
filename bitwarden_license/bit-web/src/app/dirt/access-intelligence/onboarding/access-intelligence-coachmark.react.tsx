import { Button, Link, Popover, PopoverFooter, Typography } from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

import { AccessIntelligenceCoachmarkStepId } from "./access-intelligence-coachmark-step";
import { AccessIntelligenceCoachmarkService } from "./access-intelligence-coachmark.service";
import { useSignalValue } from "./use-signal.react";

/**
 * React port of `<dirt-ai-coachmark>`: one tour step's popover. Pass it to `PopoverAnchor`
 * (Angular's `[bitPopoverAnchorFor]="ref.popover()"`), opened while the step is active.
 */
export function AccessIntelligenceCoachmark({
  stepId,
}: {
  stepId: AccessIntelligenceCoachmarkStepId;
}) {
  const { t } = useI18n();
  const service = useService(AccessIntelligenceCoachmarkService);
  const currentStepNumber = useSignalValue(service.currentStepNumber);
  const totalSteps = useSignalValue(service.totalSteps);
  const url = service.getStepLearnMoreUrl(stepId);

  return (
    <Popover
      title={service.getStepTitle(stepId)}
      onClosed={() => void service.skipTour()}
      footer={
        <PopoverFooter className="tw-flex tw-w-full tw-items-center tw-justify-between">
          <Typography as="span" variant="body2" className="tw-text-muted">
            {t("coachmarkStepIndicator", currentStepNumber, totalSteps)}
          </Typography>
          <div className="tw-flex tw-gap-2">
            {currentStepNumber > 1 && (
              <Button
                buttonType="secondary"
                type="button"
                onClick={() => service.goToPreviousStep()}
              >
                {t("back")}
              </Button>
            )}
            <Button buttonType="primary" type="button" onClick={() => service.goToNextStep()}>
              {currentStepNumber === totalSteps ? t("done") : t("next")}
            </Button>
          </div>
        </PopoverFooter>
      }
    >
      <Typography as="p" variant="body2" className="tw-mb-3">
        {service.getStepDescription(stepId)}
      </Typography>
      {url && (
        <Link
          linkType="primary"
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="tw-mb-3 tw-flex tw-items-center tw-gap-1"
          endIcon="bwi-external-link"
        >
          {t("learnMore")}
        </Link>
      )}
    </Popover>
  );
}
