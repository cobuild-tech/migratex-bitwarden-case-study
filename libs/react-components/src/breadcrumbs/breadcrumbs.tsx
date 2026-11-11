import { Children, Fragment, isValidElement, ReactElement, ReactNode } from "react";

import { Icon } from "../icon/icon";
import { Menu, MenuItem, MenuTrigger } from "../menu/menu";
import { useOverflowList } from "../overflow-list/use-overflow-list";
import type { BitwardenIcon } from "../shared/icon";
import { cx } from "../shared/cx";
import { typographyClasses } from "../typography/typography";

export type BreadcrumbProps = {
  children: ReactNode;
  icon?: BitwardenIcon;
  href?: string;
  active?: boolean;
  onClick?: () => void;
  start?: ReactNode;
};

/** Declarative breadcrumb consumed by `Breadcrumbs`. */
export function Breadcrumb(_props: BreadcrumbProps): null {
  void _props;
  return null;
}

const baseStyles =
  "tw-inline-block tw-min-w-0 !tw-m-0 tw-rounded focus-visible:!tw-text-fg-brand focus-visible:tw-outline-none focus-visible:tw-ring-2 focus-visible:tw-ring-border-focus";

function content(crumb: BreadcrumbProps) {
  return (
    <div className="tw-flex tw-min-w-0 tw-items-center tw-gap-2">
      {crumb.start}
      {crumb.icon && <Icon name={crumb.icon} className="tw-shrink-0" />}
      <span className="tw-min-w-0 tw-truncate">{crumb.children}</span>
    </div>
  );
}

export type BreadcrumbsProps = {
  children: ReactNode;
  size?: "small" | "base";
  showTrailingArrow?: boolean;
  ariaLabel?: string;
  promoteActiveAsHeading?: boolean;
  className?: string;
  titleSuffix?: ReactNode;
  /** @deprecated Overflow is measured automatically; retained for story/source compatibility. */
  maxVisible?: number;
};

export function Breadcrumbs({
  children,
  size = "base",
  showTrailingArrow = false,
  ariaLabel = "Breadcrumbs",
  promoteActiveAsHeading = false,
  className,
  titleSuffix,
}: BreadcrumbsProps) {
  const crumbs = Children.toArray(children).filter(
    (child): child is ReactElement<BreadcrumbProps> =>
      isValidElement(child) && child.type === Breadcrumb,
  );
  const list = useOverflowList({
    itemKeys: crumbs.map((crumb, index) => crumb.key ?? index),
    strategy: "middle",
  });
  const { attachList } = list;
  // Angular applies `bitTypography` h3 (h6 when small) to every crumb; `!tw-m-0` in the base
  // styles still cancels the typography margin.
  const crumbStyles = cx(baseStyles, ...typographyClasses(size === "small" ? "h6" : "h3"));
  const arrow = (
    <Icon
      name="bwi-angle-right"
      className={cx(
        "tw-shrink-0 tw-text-fg-body",
        size === "small" ? "tw-text-md tw-mx-2" : "tw-text-xl tw-mx-3",
      )}
    />
  );
  return (
    <bit-breadcrumbs
      role="navigation"
      aria-label={ariaLabel}
      className={cx("tw-flex tw-items-center tw-w-full tw-min-w-0", className)}
    >
      <div
        ref={attachList}
        {...list.listProps}
        className={cx(
          "tw-flex tw-min-w-0 tw-flex-1 tw-flex-nowrap tw-items-center",
          !list.ready && "tw-invisible",
        )}
      >
        {crumbs.map((element, index) => {
          const crumb = element.props;
          const active = crumb.active;
          const body = active ? (
            promoteActiveAsHeading ? (
              <h1 aria-current="page" className={cx(crumbStyles, "!tw-text-fg-heading")}>
                {content(crumb)}
              </h1>
            ) : (
              <span aria-current="page" className={cx(crumbStyles, "!tw-text-fg-heading")}>
                {content(crumb)}
              </span>
            )
          ) : crumb.href ? (
            <a
              href={crumb.href}
              className={cx(crumbStyles, "!tw-text-fg-body hover:!tw-text-fg-brand")}
            >
              {content(crumb)}
            </a>
          ) : (
            <button
              type="button"
              onClick={crumb.onClick}
              className={cx(crumbStyles, "!tw-text-fg-body hover:!tw-text-fg-brand")}
            >
              {content(crumb)}
            </button>
          );
          return (
            <Fragment key={element.key ?? index}>
              <span
                {...list.itemProps(index)}
                className={cx(
                  "tw-flex tw-items-center",
                  list.shouldShrink(index) ? "tw-shrink tw-min-w-0" : "tw-shrink-0",
                )}
              >
                {index > 0 && arrow}
                {body}
              </span>
              {index === 0 && (
                <span
                  {...list.triggerProps}
                  className="tw-relative tw-flex tw-shrink-0 tw-items-center"
                >
                  {arrow}
                  <MenuTrigger
                    host={null}
                    menu={
                      <Menu ariaLabel="More breadcrumbs">
                        {list.overflow.map((crumbIndex) => {
                          const item = crumbs[crumbIndex];
                          return item.props.href ? (
                            <MenuItem as="a" key={crumbIndex} href={item.props.href}>
                              {content(item.props)}
                            </MenuItem>
                          ) : (
                            <MenuItem key={crumbIndex} onClick={item.props.onClick}>
                              {content(item.props)}
                            </MenuItem>
                          );
                        })}
                      </Menu>
                    }
                  >
                    <button type="button" aria-label="More breadcrumbs" className="tw-mx-1">
                      <Icon name="bwi-ellipsis-h" />
                    </button>
                  </MenuTrigger>
                </span>
              )}
            </Fragment>
          );
        })}
        {promoteActiveAsHeading && titleSuffix && (
          <span className="tw-ms-1 tw-flex tw-shrink-0 tw-items-center">{titleSuffix}</span>
        )}
        {showTrailingArrow && arrow}
      </div>
    </bit-breadcrumbs>
  );
}
