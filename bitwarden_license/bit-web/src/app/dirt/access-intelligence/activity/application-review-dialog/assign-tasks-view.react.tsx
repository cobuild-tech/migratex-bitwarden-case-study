import { Callout, IconTile, Typography } from "@bitwarden/react-components";
import { useI18n } from "@bitwarden/react-core";
import { useDarkTheme } from "@bitwarden/vault/react/leaves";

export type AssignTasksViewProps = {
  criticalApplicationsCount: number;
  totalApplicationsCount: number;
  atRiskCriticalMembersCount: number;
};

/** React port of `<dirt-assign-tasks-view>` (embedded in the new-applications dialogs). */
export function AssignTasksView({
  criticalApplicationsCount,
  totalApplicationsCount,
  atRiskCriticalMembersCount,
}: AssignTasksViewProps) {
  const { t } = useI18n();
  // `appDarkImgSrc` on the <video>.
  const dark = useDarkTheme();
  const videoSrc = dark
    ? "/videos/access-intelligence-assign-tasks-dark.mp4"
    : "/videos/access-intelligence-assign-tasks.mp4";

  return (
    <div className="tw-flex tw-flex-col tw-gap-6" data-testid="assign-task-dialog">
      <div className="tw-flex tw-flex-col md:tw-flex-row tw-gap-6">
        <div className="tw-flex tw-flex-col tw-gap-4 tw-flex-1">
          <Callout type="info" title={t("taskSummary")} className="tw-mb-6">
            <strong>
              {t(
                "membersWithAtRiskPasswordsAndForCriticalApplications",
                atRiskCriticalMembersCount,
                criticalApplicationsCount,
              )}
            </strong>
          </Callout>

          <div
            className="tw-flex tw-items-start tw-gap-3"
            data-testid="members-with-at-risk-passwords"
          >
            <IconTile icon="bwi-users" variant="primary" size="lg" aria-hidden="true" />
            <div className="tw-flex tw-flex-col">
              <Typography as="span" variant="h2" className="tw-font-medium tw-mb-1">
                {atRiskCriticalMembersCount}
              </Typography>
              <Typography as="span" variant="body2" className="tw-text-muted">
                {t("membersWithAtRiskPwds")}
              </Typography>
            </div>
          </div>

          <div
            className="tw-flex tw-items-start tw-gap-3"
            data-testid="critical-applications-at-risk"
          >
            <IconTile icon="bwi-desktop" variant="warning" size="lg" aria-hidden="true" />
            <div className="tw-flex tw-flex-col">
              <div className="tw-flex tw-items-baseline tw-gap-2 tw-mb-1">
                <Typography as="span" variant="h2" className="tw-font-medium tw-text-main">
                  {criticalApplicationsCount}
                </Typography>
                <Typography as="span" variant="body1" className="tw-text-muted">
                  {t("ofCountTotal", totalApplicationsCount)}
                </Typography>
              </div>
              <Typography as="span" variant="body2" className="tw-text-muted">
                {t("criticalApplicationsAtRisk")}
              </Typography>
            </div>
          </div>
        </div>

        <div
          className="tw-flex tw-flex-col tw-gap-4 tw-flex-1"
          data-testid="browser-extension-video"
        >
          <video
            className="tw-w-full tw-rounded-lg"
            autoPlay
            loop
            muted
            playsInline
            src={videoSrc}
            aria-hidden="true"
          ></video>
          <Typography variant="helper" className="tw-text-muted">
            {t("membersWillReceiveSecurityTask")}
          </Typography>
        </div>
      </div>
    </div>
  );
}
