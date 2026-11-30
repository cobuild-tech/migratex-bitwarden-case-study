import { ReportProgress } from "@bitwarden/bit-common/dirt/reports/risk-insights/models/report-models";
import { ProgressBar } from "@bitwarden/react-components";
import { useI18n } from "@bitwarden/react-core";

/** Progress step → message key and bar value; same table as the deleted Angular `ReportLoadingComponent`. */
export const ProgressStepConfig = Object.freeze({
  [ReportProgress.FetchingMembers]: { message: "reviewingMemberData", progress: 20 },
  [ReportProgress.AnalyzingPasswords]: { message: "analyzingPasswords", progress: 40 },
  [ReportProgress.CalculatingRisks]: { message: "calculatingRisks", progress: 60 },
  [ReportProgress.GeneratingReport]: { message: "generatingReports", progress: 80 },
  [ReportProgress.Saving]: { message: "compilingInsightsProgress", progress: 95 },
  [ReportProgress.Complete]: { message: "reportGenerationDone", progress: 100 },
} as const);

/**
 * React port of `<>`. As in Angular, the caller should delay step changes so
 * each step shows for a minimum time.
 */
export function ReportLoading({
  progressStep = ReportProgress.FetchingMembers,
}: {
  progressStep?: ReportProgress;
}) {
  const { t } = useI18n();
  const step = ProgressStepConfig[progressStep];

  return (
    <>
      <div className="tw-flex tw-justify-center tw-items-center tw-min-h-[60vh]">
        <div className="tw-flex tw-flex-col tw-items-center tw-gap-4">
          <div className="tw-w-64" aria-label={t("loadingProgress")}>
            <ProgressBar value={step.progress} hideStartHint />
          </div>

          <span className="tw-text-main tw-text-base tw-font-medium tw-leading-4">
            {t(step.message)}
          </span>
        </div>
      </div>
    </>
  );
}
