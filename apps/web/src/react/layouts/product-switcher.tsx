import { Ref, useMemo } from "react";
import { map } from "rxjs";

import {
  Icon,
  IconTile,
  Menu,
  MenuItem,
  MenuTrigger,
  NavItem,
  PopoverAnchor,
  useSideNav,
} from "@bitwarden/react-components";
import { useI18n, useObservable, useRouteHref, useService } from "@bitwarden/react-core";
import { useCoachmarkAnchor } from "@bitwarden/vault-react";

import { UpgradeNavButtonComponent } from "../../app/billing/individual/upgrade/upgrade-nav-button/upgrade-nav-button/upgrade-nav-button.component";
import {
  ProductSwitcherItem,
  ProductSwitcherService,
} from "../../app/layouts/product-switcher/shared/product-switcher.service";
import { AngularComponentHost } from "../angular-component-host";

const NO_PRODUCTS: ProductSwitcherItem[] = [];

function SwitchButton({
  ref,
  coachmark,
  ...props
}: React.ComponentProps<"button"> & {
  ref?: Ref<HTMLButtonElement>;
  coachmark: ReturnType<typeof useCoachmarkAnchor>;
}) {
  return (
    <PopoverAnchor
      popover={coachmark.popover}
      open={coachmark.open}
      onOpenChange={coachmark.onOpenChange}
      position={coachmark.position}
      spotlight={coachmark.open}
      closeOnBackdropClick={false}
      host={null}
    >
      <button ref={ref} {...props} />
    </PopoverAnchor>
  );
}

/**
 * React port of `NavigationProductSwitcherComponent` (`navigation-product-switcher`): a product
 * menu under VFO1, a list of product nav items otherwise, plus the "More from Bitwarden" links.
 * `variant="secondary"` (the Admin Console nav) draws a neutral product tile.
 */
export function ProductSwitcher({ variant = "primary" }: { variant?: "primary" | "secondary" }) {
  const { t } = useI18n();
  const service = useService(ProductSwitcherService);
  const href = useRouteHref();
  const sideNav = useSideNav();
  const coachmark = useCoachmarkAnchor("switchProducts");

  const products$ = useMemo(() => service.products$, [service]);
  const accessible = useObservable(
    useMemo(() => products$.pipe(map((products) => products.bento ?? NO_PRODUCTS)), [products$]),
    NO_PRODUCTS,
  );
  const more = useObservable(
    useMemo(
      () =>
        products$.pipe(
          // Organizations first in the "other" list, matching the Angular switcher's intent.
          map((products) =>
            [...(products.other ?? [])].sort((product) =>
              product.name === "Organizations" ? -1 : 1,
            ),
          ),
        ),
      [products$],
    ),
    NO_PRODUCTS,
  );
  const showUpgrade = useObservable(service.shouldShowPremiumUpgradeButton$, false);
  const active = accessible.find((product) => product.isActive);
  const vfo1 = sideNav.version === "vfo1";
  const tileVariant = variant === "secondary" ? "gray" : "primary";

  const moreLink = (product: ProductSwitcherItem, vfo1Row: boolean) => {
    const { route, external } = product.marketingRoute ?? { route: "", external: false };
    const name = product.otherProductOverrides?.name ?? product.name;
    const supporting = product.otherProductOverrides?.supportingText;
    const body = vfo1Row ? (
      <div className="tw-flex tw-w-full tw-items-center tw-justify-between">
        <div>
          <div className="tw-flex tw-items-center tw-gap-2 tw-text-base">
            <Icon name={product.icon} />
            <div>{name}</div>
          </div>
          {supporting && <div className="tw-text-xs tw-font-normal">{supporting}</div>}
        </div>
        <Icon name="bwi-angle-right" className="tw-text-xl" />
      </div>
    ) : (
      <>
        <Icon name={product.icon} fixedWidth className="tw-mt-1 tw-mx-1" />
        <div>
          {name}
          {supporting && <div className="tw-text-xs tw-font-normal">{supporting}</div>}
        </div>
      </>
    );
    const props = external
      ? { href: route as string, target: "_blank", rel: "noreferrer" }
      : { href: href(route), rel: "noreferrer" };
    return vfo1Row ? (
      <MenuItem
        key={product.name}
        as="a"
        {...props}
        className="[&_span]:tw-w-full !tw-no-underline"
      >
        {body}
      </MenuItem>
    ) : (
      <div key={product.name} className="tw-ps-2 tw-pe-2">
        <a
          {...props}
          className="tw-flex tw-px-3 tw-py-2 tw-rounded-md tw-font-medium !tw-text-fg-nav !tw-no-underline hover:tw-bg-hover-contrast"
        >
          {body}
        </a>
      </div>
    );
  };

  if (vfo1) {
    const open = sideNav.open;
    return (
      <MenuTrigger
        menu={
          <Menu
            footer={
              more.length > 0 ? (
                <div>{more.map((product) => moreLink(product, true))}</div>
              ) : undefined
            }
          >
            <div
              role="none"
              className="tw-flex tw-flex-col tw-gap-1"
              style={{ width: `calc(${sideNav.widthRem}rem - 32px)` }}
            >
              {accessible.map((product) => (
                <MenuItem
                  key={product.name}
                  as="a"
                  href={href(product.appRoute)}
                  aria-current={product.isActive ? "page" : undefined}
                  start={
                    <>
                      <Icon
                        name="bwi-check"
                        className={product.isActive ? undefined : "tw-opacity-0"}
                      />
                      <Icon name={product.icon} />
                    </>
                  }
                  className={
                    product.isActive ? "tw-bg-bg-brand-softer tw-text-fg-heading" : undefined
                  }
                >
                  {product.name}
                </MenuItem>
              ))}
            </div>
          </Menu>
        }
      >
        <SwitchButton
          coachmark={coachmark}
          type="button"
          aria-label={t("switchProducts")}
          className={`tw-w-full tw-flex tw-items-center hover:tw-bg-bg-nav-hover ${
            open
              ? "tw-p-3 tw-justify-between tw-rounded-2xl"
              : "tw-p-1 tw-py-3 !tw-pe-0 tw-rounded-lg tw-justify-center"
          }`}
        >
          <div className="tw-flex tw-items-center tw-gap-3 tw-min-w-0">
            {active && (
              <>
                <IconTile size={open ? "base" : "sm"} icon={active.icon} variant={tileVariant} />
                {open && <span className="tw-truncate">{active.name}</span>}
              </>
            )}
          </div>
          <Icon name="bwi-up-down-btn" />
        </SwitchButton>
      </MenuTrigger>
    );
  }

  return (
    <>
      {accessible.length > 1 &&
        accessible.map((product) => (
          <NavItem
            key={product.name}
            icon={product.icon}
            text={product.name}
            href={href(product.appRoute)}
            active={product.isActive}
          />
        ))}
      {showUpgrade && <AngularComponentHost component={UpgradeNavButtonComponent} />}
      {more.length > 0 && (
        <section className="tw-mt-2 tw-flex tw-w-full tw-flex-col tw-gap-2 tw-border-0">
          <span className="tw-text-xs !tw-text-fg-nav tw-p-2 tw-pb-0">
            {t("moreFromBitwarden")}
          </span>
          {more.map((product) => moreLink(product, false))}
        </section>
      )}
    </>
  );
}
