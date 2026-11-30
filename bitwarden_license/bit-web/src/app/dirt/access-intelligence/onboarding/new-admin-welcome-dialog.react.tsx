import { useRef, useState } from "react";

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
import { useI18n, useNavigate } from "@bitwarden/react-core";
import {
  VaultCarousel,
  VaultCarouselHandle,
  VaultCarouselSlide,
} from "@bitwarden/vault/react/carousel";

import type { NewAdminWelcomeCarouselDialogData } from "./new-admin-welcome-dialog.types";
import { OnboardingService } from "./services/onboarding.service";

const TOTAL_SLIDES = 4;

const SLIDES = [
  {
    image: "dashboard-overview.svg",
    width: 923,
    height: 496,
    title: "yourEntireOrgsSecurityInOneView",
    body: "accessIntelligenceGivesYouSinglePlace",
  },
  {
    image: "at-risk-passwords.svg",
    width: 595,
    height: 306,
    title: "youSetThePrioritiesWeSurfaceTheRisks",
    body: "youMarkWhichAppsAreMostCritical",
  },
  {
    image: "critical-applications.svg",
    width: 595,
    height: 260,
    title: "trackImprovementsAcrossYourTeam",
    body: "membersAreAutomaticallyNotified",
  },
  {
    image: "vault-items.svg",
    width: 595,
    height: 282,
    title: "importYourOrgDataToGetStarted",
    body: "onceItHasTheVaultData",
  },
];

/** React port of `NewAdminWelcomeDialogComponent`. */
/**
 * Route-scoped services (route `providers` / lazy `AccessIntelligenceModule`). React dialogs open
 * through `ReactDialogBridge` under the root injector, where these don't resolve (NG0201), so the
 * opener passes the instances it resolved through the route injector (u27 precedent).
 */
type NewAdminWelcomeDialogReactData = NewAdminWelcomeCarouselDialogData & {
  onboardingService: OnboardingService;
};

export function NewAdminWelcomeDialog() {
  const { t } = useI18n();
  const ref = useDialogRef();
  const data = useDialogData<NewAdminWelcomeDialogReactData>();
  const navigate = useNavigate();
  const { onboardingService } = data;
  const carousel = useRef<VaultCarouselHandle>(null);
  const [currentSlide, setCurrentSlide] = useState(0);
  const isFirstSlide = currentSlide === 0;
  const isLastSlide = currentSlide === TOTAL_SLIDES - 1;

  const onSkip = async () => {
    await onboardingService.setNewAdminWelcomeDialogAcknowledged();
    await ref.close();
  };

  const onImportData = async () => {
    await onboardingService.setNewAdminWelcomeDialogAcknowledged();
    await ref.close();
    await navigate(["/organizations", data.organizationId, "settings", "tools", "import"], {
      queryParams: { returnTo: "access-intelligence" },
    });
  };

  const slides: VaultCarouselSlide[] = SLIDES.map((slide) => ({
    label: t(slide.title),
    noFocusableChildren: true,
    content: (
      <div className="tw-flex tw-flex-col tw-items-center tw-gap-4 tw-text-center">
        <img
          src={`/images/access-intelligence/${slide.image}`}
          width={slide.width}
          height={slide.height}
          className="tw-w-full tw-h-auto"
          alt=""
          aria-hidden="true"
        />
        <Typography as="h2" variant="h2">
          {t(slide.title)}
        </Typography>
        <p className="tw-text-fg-body">{t(slide.body)}</p>
      </div>
    ),
  }));

  return (
    <Dialog size="large">
      <div className="tw-text-center">
        <VaultCarousel
          ref={carousel}
          hideArrows
          label={t("accessIntelligenceWelcomeTour")}
          onSlideChange={setCurrentSlide}
          slides={slides}
          actions={
            <div className="tw-flex tw-justify-center tw-gap-4 tw-mt-4">
              {isFirstSlide ? (
                <Button
                  type="button"
                  buttonType="secondary"
                  data-testid="skip-btn"
                  onClick={(): void => void onSkip()}
                >
                  {t("skip")}
                </Button>
              ) : (
                <Button
                  type="button"
                  buttonType="secondary"
                  data-testid="back-btn"
                  onClick={() => carousel.current?.prevSlide()}
                >
                  {t("back")}
                </Button>
              )}
              {isLastSlide ? (
                <Button
                  type="button"
                  buttonType="primary"
                  data-testid="import-btn"
                  onClick={(): void => void onImportData()}
                >
                  {t("importData")}
                </Button>
              ) : (
                <Button
                  type="button"
                  buttonType="primary"
                  data-testid="next-btn"
                  onClick={() => carousel.current?.nextSlide()}
                >
                  {t("next")}
                </Button>
              )}
            </div>
          }
        />
      </div>
    </Dialog>
  );
}

/** `NewAdminWelcomeDialogComponent.showDialog`: opens unless already acknowledged. */
export async function showNewAdminWelcomeDialog(
  dialogs: DialogService,
  onboardingService: OnboardingService,
  logger: LogService,
  organizationId: OrganizationId,
): Promise<DialogRef<unknown, NewAdminWelcomeDialogReactData> | undefined> {
  if (await onboardingService.isNewAdminWelcomeDialogAcknowledged()) {
    logger.info(
      "[Access Intelligence Onboarding] Welcome dialog already acknowledged, skipping dialog display.",
    );
    return;
  }
  return dialogs.open<unknown, NewAdminWelcomeDialogReactData>(NewAdminWelcomeDialog, {
    data: { organizationId, onboardingService },
    width: "600px",
    disableClose: true,
  });
}
