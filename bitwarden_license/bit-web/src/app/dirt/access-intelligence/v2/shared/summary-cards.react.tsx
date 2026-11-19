import { cx, Link, Typography } from "@bitwarden/react-components";
import { useI18n } from "@bitwarden/react-core";

export type SummaryCounts = {
  totalAtRiskMemberCount?: number;
  totalMemberCount?: number;
  totalAtRiskApplicationCount?: number;
  totalApplicationCount?: number;
} | null;

const CARD =
  "tw-flex-1 tw-box-border tw-bg-background tw-block tw-text-main tw-border-solid tw-border tw-border-secondary-300 tw-rounded-lg tw-p-4";

function SummaryCard({
  labelKey,
  labelId,
  linkKey,
  value,
  total,
  highlighted,
  onView,
}: {
  labelKey: string;
  labelId: string;
  linkKey: string;
  value?: number;
  total?: number;
  highlighted: boolean;
  onView: () => void;
}) {
  const { t } = useI18n();
  return (
    <div
      role="region"
      aria-label={t(labelKey)}
      className={cx(CARD, highlighted && "tw-bg-primary-100")}
    >
      <div className="tw-flex tw-flex-col tw-gap-1">
        <Typography as="span" variant="h6" className="tw-flex tw-text-main" id={labelId}>
          {t(labelKey)}
        </Typography>
        <div className="tw-flex tw-items-baseline tw-gap-2" role="status" aria-live="polite">
          <Typography as="span" variant="h3" className="!tw-mb-0" aria-describedby={labelId}>
            {value}
          </Typography>
          <Typography as="span" variant="body2">
            {t("cardMetrics", total)}
          </Typography>
        </div>
        <div className="tw-flex tw-items-baseline tw-mt-1 tw-gap-2">
          <Typography as="p" variant="body1" className="tw-mb-0">
            <Link
              as="button"
              type="button"
              aria-label={t(linkKey) + ": " + t(labelKey)}
              onClick={onView}
            >
              {t(linkKey)}
            </Link>
          </Typography>
        </div>
      </div>
    </div>
  );
}

/**
 * The two at-risk summary cards shared by the all- and critical-applications tabs (identical
 * markup in both Angular templates; only the ids / invoker ids differ by `idPrefix`).
 */
export function SummaryCards({
  idPrefix,
  summary,
  openInvokerId,
  onViewMembers,
  onViewApps,
}: {
  idPrefix: "allAppsOrg" | "criticalApps";
  summary: SummaryCounts;
  openInvokerId?: string;
  onViewMembers: () => void;
  onViewApps: () => void;
}) {
  const membersId = `${idPrefix}AtRiskMembers`;
  const appsId = `${idPrefix}AtRiskApplications`;
  return (
    <div className="tw-flex tw-gap-6">
      <SummaryCard
        labelKey="atRiskMembers"
        labelId={`${membersId}Label`}
        linkKey="viewAtRiskMembers"
        value={summary?.totalAtRiskMemberCount}
        total={summary?.totalMemberCount}
        highlighted={openInvokerId === membersId}
        onView={onViewMembers}
      />
      <SummaryCard
        labelKey="atRiskApplications"
        labelId={`${appsId}Label`}
        linkKey="viewAtRiskApplications"
        value={summary?.totalAtRiskApplicationCount}
        total={summary?.totalApplicationCount}
        highlighted={openInvokerId === appsId}
        onView={onViewApps}
      />
    </div>
  );
}
