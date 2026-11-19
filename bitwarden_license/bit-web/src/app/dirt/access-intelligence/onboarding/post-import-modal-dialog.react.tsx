import { OrganizationId } from "@bitwarden/common/types/guid";
import { LogService } from "@bitwarden/logging";
import {
  Button,
  Dialog,
  DialogRef,
  DialogService,
  Typography,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

import { AccessIntelligenceCoachmarkService } from "./access-intelligence-coachmark.service";
import type { PostImportModalDialogData } from "./post-import-modal-dialog.component";
import { OnboardingService } from "./services/onboarding.service";

/** React port of `PostImportModalDialogComponent`. */
/**
 * Route-scoped services (route `providers` / lazy `AccessIntelligenceModule`). React dialogs open
 * through `ReactDialogBridge` under the root injector, where these don't resolve (NG0201), so the
 * opener passes the instances it resolved through the route injector (u27 precedent).
 */
type PostImportModalDialogReactData = PostImportModalDialogData & {
  onboardingService: OnboardingService;
  coachmarkService: AccessIntelligenceCoachmarkService;
};

export function PostImportModalDialog() {
  const { t } = useI18n();
  const ref = useDialogRef();
  const data = useDialogData<PostImportModalDialogReactData>();
  const { onboardingService, coachmarkService } = data;
  const logger = useService(LogService);

  const onStartTour = async () => {
    await onboardingService.setPostImportDialogAcknowledged();
    await coachmarkService.startTour(data.organizationId);
    await ref.close();
  };

  const onSkip = async () => {
    await onboardingService
      .setPostImportDialogAcknowledged()
      .then(() => ref.close())
      .catch((error: unknown) => {
        logger.error("[Post Import Modal Dialog] Error acknowledging post-import dialog", error);
      });
  };

  return (
    <Dialog size="large">
      <div className="tw-flex tw-flex-col tw-text-center tw-gap-4">
        <div className="tw-flex tw-justify-center tw-items-center tw-mb-4 tw-w-full">
          <img
            src="/images/access-intelligence/dashboard-overview.svg"
            width={923}
            height={496}
            className="tw-w-full tw-h-auto"
            alt=""
            aria-hidden="true"
          />
        </div>
        <div className="tw-flex tw-flex-col tw-w-[65%] tw-mx-auto">
          <Typography as="h2" variant="h2">
            {t("yourDataIsInLetsPutItToWork")}
          </Typography>
          <Typography as="p" variant="body1">
            {t("takeAQuickTourOfAccessIntelligence")}
          </Typography>
          <div className="tw-flex tw-justify-center tw-gap-6 tw-m-4">
            <Button type="button" buttonType="secondary" onClick={(): void => void onSkip()}>
              {t("skip")}
            </Button>
            <Button type="button" buttonType="primary" onClick={(): void => void onStartTour()}>
              {t("startTour")}
            </Button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}

/** `PostImportModalDialogComponent.showDialog`: opens unless already acknowledged. */
export async function showPostImportModalDialog(
  dialogs: DialogService,
  onboardingService: OnboardingService,
  coachmarkService: AccessIntelligenceCoachmarkService,
  logger: LogService,
  organizationId: OrganizationId,
): Promise<DialogRef<unknown, PostImportModalDialogReactData> | undefined> {
  if (await onboardingService.isPostImportDialogAcknowledged()) {
    // Same (welcome-dialog) message as the Angular original.
    logger.info(
      "[Access Intelligence Onboarding] Welcome dialog already acknowledged, skipping dialog display.",
    );
    return;
  }
  return dialogs.open<unknown, PostImportModalDialogReactData>(PostImportModalDialog, {
    data: { organizationId, onboardingService, coachmarkService },
    width: "600px",
    disableClose: true,
  });
}
