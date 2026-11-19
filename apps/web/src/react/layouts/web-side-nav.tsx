import { ReactNode, useMemo } from "react";
import { switchMap } from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { NavDivider, SideNav, useSideNav } from "@bitwarden/react-components";
import { useObservable, useService } from "@bitwarden/react-core";
import { Vfo1TourCalloutService } from "@bitwarden/vault";
import { VaultTourCallout } from "@bitwarden/vault-react";

import { UpgradeCalloutComponent } from "../../app/billing/individual/upgrade/upgrade-nav-button/upgrade-callout/upgrade-callout.component";
import { AccountMenuComponent } from "../../app/layouts/header/account-menu.component";
import { ProductSwitcherService } from "../../app/layouts/product-switcher/shared/product-switcher.service";
import { AngularComponentHost } from "../angular-component-host";

import { useFeatureFlag } from "./layout-hooks";
import { ProductSwitcher } from "./product-switcher";

export type WebSideNavProps = {
  variant?: "primary" | "secondary";
  /** The `bit-nav-logo`, rendered first, above the nav body. */
  logo: ReactNode;
  children?: ReactNode;
};

/**
 * React port of `WebSideNavComponent` (`app-side-nav`): the shared logo, nav body, product
 * switcher, account menu and callout slots. The account menu and the premium upgrade callout stay
 * Angular, hosted, until they are ported.
 */
export function WebSideNav({ variant = "primary", logo, children }: WebSideNavProps) {
  const vfo1 = useFeatureFlag(FeatureFlag.VFO1Foundation);
  const sideNav = useSideNav();
  const accountService = useService(AccountService);
  const tourCallout = useService(Vfo1TourCalloutService);
  const productSwitcher = useService(ProductSwitcherService);

  const showUpgrade = useObservable(productSwitcher.shouldShowPremiumUpgradeButton$, false);
  const claimsSlot = useObservable(
    useMemo(
      () =>
        accountService.activeAccount$.pipe(
          getUserId,
          switchMap((userId) => tourCallout.claimsSlot$(userId)),
        ),
      [accountService, tourCallout],
    ),
    false,
  );

  return (
    <SideNav variant={variant}>
      {logo}
      {children}
      <div className="tw-mt-auto">
        {/* slot=product-switcher */}
        {sideNav.version === "default" && <NavDivider />}
        <ProductSwitcher variant={variant} />
        {/* slot=account: the header account menu is shown instead while VFO1 is off */}
        {vfo1 && (
          <AngularComponentHost
            component={AccountMenuComponent}
            inputs={{ expanded: sideNav.open }}
          />
        )}
        {/* slot=callout */}
        {vfo1 && <VaultTourCallout />}
        {!(vfo1 && claimsSlot) && showUpgrade && (
          <AngularComponentHost component={UpgradeCalloutComponent} />
        )}
      </div>
    </SideNav>
  );
}
