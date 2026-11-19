import { MouseEvent } from "react";
import { BitwardenIcon, ButtonType } from "@bitwarden/components";
import { Button, Icon, Link, Typography } from "@bitwarden/react-components";

export type ActivityCardProps = {
  title: string;
  /** Metric text shown next to the icon. */
  cardMetrics: string;
  /** Text below the metric. */
  metricDescription: string;
  actionText?: string;
  showActionLink?: boolean;
  /** Icon next to the metric; none when null. */
  iconClass?: BitwardenIcon | null;
  iconColorClass?: string;
  /** When set, a button shows instead of the action link. */
  buttonText?: string;
  buttonType?: ButtonType;
  onButtonClick?: () => void;
  /** Put on the root element as `data-testid`. */
  testId: string;
  onActionClick?: () => void;
};

/** React port of `<dirt-activity-card>`; the Angular host classes sit on the outer div. */
export function ActivityCard({
  title,
  cardMetrics,
  metricDescription,
  actionText = "",
  showActionLink = false,
  iconClass = null,
  iconColorClass = "tw-text-muted",
  buttonText = "",
  buttonType = "primary",
  onButtonClick,
  testId,
  onActionClick,
}: ActivityCardProps) {
  return (
    <div className="tw-box-border tw-bg-background tw-block tw-text-main tw-border-solid tw-border-secondary-100 tw-border [&:not(bit-layout_*)]:tw-rounded-lg tw-rounded-lg tw-p-6 tw-min-h-56 tw-overflow-hidden">
      <div className="tw-flex tw-flex-col" data-testid={testId}>
        <Typography as="span" variant="h6" className="tw-flex tw-text-main">
          {title}
        </Typography>
        <div className="tw-flex tw-items-baseline tw-gap-2">
          {iconClass && <Icon name={iconClass} className={iconColorClass} aria-hidden="true" />}
          <Typography as="span" variant="h3">
            {cardMetrics}
          </Typography>
        </div>
        <div className="tw-flex tw-items-baseline tw-mt-4 tw-gap-2">
          <Typography as="span" variant="body2">
            {metricDescription}
          </Typography>
        </div>
        {buttonText && (
          <div className="tw-flex tw-items-baseline tw-mt-4 tw-gap-2">
            <Button
              type="button"
              size="small"
              buttonType={buttonType}
              aria-label={buttonText}
              onClick={() => onButtonClick?.()}
            >
              {buttonText}
            </Button>
          </div>
        )}
        {showActionLink && !buttonText && (
          <div className="tw-flex tw-items-baseline tw-mt-4 tw-gap-2">
            <Typography as="p" variant="body1">
              <Link
                href="#"
                rel="noreferrer"
                onClick={(event: MouseEvent<HTMLAnchorElement>) => {
                  onActionClick?.();
                  event.preventDefault();
                }}
              >
                {actionText}
              </Link>
            </Typography>
          </div>
        )}
      </div>
    </div>
  );
}
