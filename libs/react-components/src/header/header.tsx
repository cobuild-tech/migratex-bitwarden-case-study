import { Children, cloneElement, isValidElement, ReactElement, ReactNode } from "react";

import {
  Breadcrumb,
  BreadcrumbProps,
  Breadcrumbs,
  BreadcrumbsProps,
} from "../breadcrumbs/breadcrumbs";
import { Icon } from "../icon/icon";
import type { BitwardenIcon } from "../shared/icon";
import { cx } from "../shared/cx";

export type HeaderProps = {
  title: string;
  icon?: BitwardenIcon;
  breadcrumbs?: ReactNode;
  titlePrefix?: ReactNode;
  titleSuffix?: ReactNode;
  subtitle?: ReactNode;
  tabs?: ReactNode;
  children?: ReactNode;
  /** `[slot=secondary]`: a right-aligned row under the actions. The VFO1 header has no such slot. */
  secondary?: ReactNode;
  promotedHeading?: ReactNode;
  version?: "default" | "vfo1";
  className?: string;
};

/** Page header with explicit React slots matching the Angular projection slots. */
export function Header({
  title,
  icon,
  breadcrumbs,
  titlePrefix,
  titleSuffix,
  subtitle,
  tabs,
  children,
  secondary,
  promotedHeading,
  version = "vfo1",
  className,
}: HeaderProps) {
  const breadcrumbElement =
    isValidElement<BreadcrumbsProps>(breadcrumbs) && breadcrumbs.type === Breadcrumbs
      ? breadcrumbs
      : null;
  const activeBreadcrumb = breadcrumbElement
    ? Children.toArray(breadcrumbElement.props.children).find(
        (child): child is ReactElement<BreadcrumbProps> =>
          isValidElement<BreadcrumbProps>(child) &&
          child.type === Breadcrumb &&
          child.props.active === true,
      )
    : undefined;
  const autoPromote = version === "vfo1" && activeBreadcrumb != null;
  const renderedBreadcrumbs =
    breadcrumbElement && autoPromote
      ? cloneElement(breadcrumbElement, { promoteActiveAsHeading: true, titleSuffix })
      : breadcrumbs;
  if (version === "default")
    return (
      <bit-header className={cx("tw-@container tw-block", className)}>
        <header className="-tw-mt-6 -tw-mx-8 tw-mb-3 tw-flex tw-flex-col tw-gap-4 tw-py-6 tw-px-8">
          <div className="tw-flex">
            <div className="tw-flex tw-min-w-0 tw-flex-1 tw-flex-col tw-gap-2">
              {breadcrumbs}
              <h1 className="tw-m-0 tw-mr-2 tw-leading-10 tw-flex tw-gap-1" title={title}>
                <span className="tw-truncate">
                  {icon && <Icon name={icon} />} {title}
                </span>
                {titleSuffix}
              </h1>
              {subtitle}
            </div>
            <div className="tw-ml-auto tw-flex tw-flex-col tw-gap-4">
              <div className="tw-flex tw-min-w-max tw-items-center tw-justify-end tw-gap-2">
                {children}
              </div>
              <div className="tw-ml-auto empty:tw-hidden">{secondary}</div>
            </div>
          </div>
          {tabs && (
            <div data-tabs className="-tw-mb-px">
              {tabs}
            </div>
          )}
        </header>
      </bit-header>
    );
  return (
    <bit-header className={cx("tw-@container tw-block", className)}>
      <header className="tw-mb-8 tw-flex tw-flex-col tw-gap-6 tw-pt-8">
        <div className="tw-flex tw-flex-col @2xl:tw-flex-row tw-gap-4">
          <div className="tw-flex tw-min-w-0 tw-flex-1 tw-flex-col tw-gap-2">
            {renderedBreadcrumbs}
            <div className="tw-flex tw-items-center tw-gap-1">
              {promotedHeading ??
                (!autoPromote && (
                  <h1
                    className="tw-m-0 tw-flex tw-min-w-0 tw-items-center tw-leading-10"
                    title={title}
                  >
                    <span className="tw-flex tw-min-w-0 tw-items-center tw-gap-3">
                      {titlePrefix}
                      <span className="tw-truncate">
                        {icon && <Icon name={icon} />} {title}
                      </span>
                    </span>
                  </h1>
                ))}
              {!autoPromote && titleSuffix}
            </div>
            {subtitle && <div className="tw-text-fg-body tw-max-w-[800px]">{subtitle}</div>}
          </div>
          <div className="tw-flex tw-min-w-max tw-items-center tw-gap-3">{children}</div>
        </div>
        {tabs && (
          <div data-tabs className="-tw-mb-px">
            {tabs}
          </div>
        )}
      </header>
    </bit-header>
  );
}
