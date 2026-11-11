import { MouseEvent, ReactNode } from "react";

import { BitSvg } from "@bitwarden/assets/svg";
import {
  Badge,
  BaseCard,
  CardContent,
  ChipAction,
  Skeleton,
  StatusLockup,
  Svg,
} from "@bitwarden/react-components";
import { useI18n } from "@bitwarden/react-core";

export const ReportVariant = {
  Enabled: "Enabled",
  RequiresPremium: "RequiresPremium",
  RequiresUpgrade: "RequiresUpgrade",
  RequiresEnterprise: "RequiresEnterprise",
} as const;

export type ReportVariant = (typeof ReportVariant)[keyof typeof ReportVariant];

export type ReportEntry = {
  title: string;
  description: string;
  route: string;
  icon: BitSvg;
  variant: ReportVariant;
};

export type ReportCardProps = ReportEntry & {
  premiumLabel: string;
  upgradeLabel: string;
  onNavigate?: (route: string) => void;
  onPremiumUpgrade?: () => void;
};

/** Shared card used by personal and organization report homes. */
export function ReportCard({
  title,
  description,
  route,
  icon,
  variant,
  premiumLabel,
  upgradeLabel,
  onNavigate,
  onPremiumUpgrade,
}: ReportCardProps) {
  const restricted = variant !== ReportVariant.Enabled;
  const navigate = (event: MouseEvent<HTMLAnchorElement>) => {
    if (onNavigate == null) return;
    event.preventDefault();
    onNavigate(route);
  };

  return (
    <a
      href={route}
      onClick={navigate}
      className="tw-block tw-h-full tw-max-w-72 tw-rounded-xl !tw-text-main tw-transition-all hover:tw-scale-105 hover:tw-no-underline focus:tw-outline-none focus:tw-ring focus:tw-ring-primary-700 focus:tw-ring-offset-2"
    >
      <BaseCard className="tw-relative tw-overflow-hidden tw-h-full">
        <div
          className={`tw-flex tw-h-28 tw-bg-background-alt2 tw-text-center tw-text-primary-300${
            restricted ? " tw-grayscale" : ""
          }`}
        >
          <div className="tw-m-auto tw-size-20 tw-content-center">
            <Svg content={icon} aria-hidden="true" className="tw-h-full" />
          </div>
        </div>
        <CardContent className={restricted ? "tw-grayscale" : undefined}>
          <h3 className="tw-mb-4 tw-text-xl tw-font-medium">{title}</h3>
          <p className="tw-mb-0">{description}</p>
        </CardContent>
        {variant === ReportVariant.RequiresPremium ? (
          <ChipAction
            type="button"
            label={premiumLabel}
            startIcon="bwi-premium"
            variant="accent-primary"
            className="tw-absolute tw-left-2 tw-top-2"
            onClick={(event: MouseEvent<HTMLButtonElement>) => {
              event.preventDefault();
              event.stopPropagation();
              onPremiumUpgrade?.();
            }}
          />
        ) : variant === ReportVariant.RequiresUpgrade ? (
          <Badge variant="primary" className="tw-absolute tw-left-2 tw-top-2">
            {upgradeLabel}
          </Badge>
        ) : null}
      </BaseCard>
    </a>
  );
}

export function ReportList({
  reports,
  premiumLabel,
  upgradeLabel,
  empty,
  onNavigate,
  onPremiumUpgrade,
}: {
  reports: ReportEntry[];
  premiumLabel: string;
  upgradeLabel: string;
  empty?: ReactNode;
  onNavigate?: (route: string) => void;
  onPremiumUpgrade?: () => void;
}) {
  const { t } = useI18n();
  if (reports.length === 0) return <>{empty}</>;
  // Entries carry i18n keys; Angular's report-list translates them with the i18n pipe.
  return (
    <div className="tw-inline-grid tw-place-items-stretch tw-place-content-center tw-grid-cols-1 @xl:tw-grid-cols-2 @4xl:tw-grid-cols-3 tw-gap-4 [&_a]:tw-max-w-none @5xl:[&_a]:tw-max-w-72">
      {reports.map((report) => (
        <div key={report.route}>
          <ReportCard
            {...report}
            title={t(report.title)}
            description={t(report.description)}
            premiumLabel={premiumLabel}
            upgradeLabel={upgradeLabel}
            onNavigate={onNavigate}
            onPremiumUpgrade={onPremiumUpgrade}
          />
        </div>
      ))}
    </div>
  );
}

/** Consistent loading/error/empty presentation for all report pages. */
export function ReportSurfaceState({
  kind,
  title,
  description,
}: {
  kind: "loading" | "error" | "empty";
  title: string;
  description?: string;
}) {
  if (kind === "loading") {
    return (
      <div
        role="status"
        aria-label={title}
        className="tw-grid tw-grid-cols-1 @xl:tw-grid-cols-2 tw-gap-4"
      >
        {[0, 1, 2].map((item) => (
          <BaseCard key={item} className="tw-h-56 tw-p-6">
            <Skeleton className="tw-h-full tw-w-full" />
          </BaseCard>
        ))}
      </div>
    );
  }
  return (
    <StatusLockup
      title={title}
      description={description}
      graphic={<i className={`bwi ${kind === "error" ? "bwi-error" : "bwi-search"}`} />}
    />
  );
}
