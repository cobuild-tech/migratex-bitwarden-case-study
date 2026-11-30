import { useMemo } from "react";
import { map } from "rxjs";

import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import {
  Header,
  HeaderProps,
  Icon,
  IconButton,
  Menu,
  MenuItem,
  MenuTrigger,
} from "@bitwarden/react-components";
import { useI18n, useObservable, useRouteHref, useService } from "@bitwarden/react-core";

import {
  ProductSwitcherItem,
  ProductSwitcherService,
} from "../app/layouts/product-switcher/shared/product-switcher.service";

import { AccountMenu } from "./layouts/account-menu";

const NO_PRODUCTS: ProductSwitcherItem[] = [];

function HeaderProductSwitcher() {
  const { t } = useI18n();
  const href = useRouteHref();
  const service = useService(ProductSwitcherService);
  const products = useObservable(
    useMemo(
      () =>
        service.products$.pipe(map((value) => [...(value.bento ?? []), ...(value.other ?? [])])),
      [service],
    ),
    NO_PRODUCTS,
  );
  if (products.length === 0) return null;
  return (
    <MenuTrigger
      menu={
        <Menu>
          {products.map((product) => {
            const marketing = product.marketingRoute;
            const external = marketing?.external === true;
            const route = marketing?.route ?? product.appRoute;
            return (
              <MenuItem
                key={product.name}
                as="a"
                href={external ? String(route) : href(route)}
                target={external ? "_blank" : undefined}
                rel={external ? "noreferrer" : undefined}
                start={<Icon name={product.icon} />}
              >
                {product.otherProductOverrides?.name ?? product.name}
              </MenuItem>
            );
          })}
        </Menu>
      }
    >
      <IconButton
        type="button"
        icon="bwi-grid"
        buttonType="secondary"
        label={t("switchProducts")}
      />
    </MenuTrigger>
  );
}

/**
 * React port of the web `app-header` (`web-header.component.html`): `bit-header` with the
 * product switcher and account menu while VFO1 is off. Those two stay Angular, hosted, until the
 * layout shell is ported (u31). `bit-header` also picks its layout from the VFO1 flag.
 */
export function WebHeader({ children, ...props }: Omit<HeaderProps, "version">) {
  const config = useService(ConfigService);
  const vfo1Enabled$ = useMemo(() => config.getFeatureFlag$(FeatureFlag.VFO1Foundation), [config]);
  const vfo1Enabled = useObservable(vfo1Enabled$, false);
  return (
    <Header {...props} version={vfo1Enabled ? "vfo1" : "default"}>
      {children}
      {!vfo1Enabled && (
        <>
          <HeaderProductSwitcher />
          <AccountMenu />
        </>
      )}
    </Header>
  );
}
