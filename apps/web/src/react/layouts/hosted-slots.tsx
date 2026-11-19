import { ReactNode } from "react";

import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { VaultManageNavComponent } from "@bitwarden/vault";

import { BillingFreeFamiliesNavItemComponent } from "../../app/billing/shared/billing-free-families-nav-item.component";
import { PamOrgNavSlotComponent } from "../../app/pam/org-nav-slot/pam-org-nav-slot.component";
import { PamUserNavSlotComponent } from "../../app/pam/user-nav-slot/pam-user-nav-slot.component";
import { AngularComponentHost } from "../angular-component-host";

import { NavSlot } from "./layout-models";

/**
 * The nav pieces no unit has ported to React. They stay Angular, hosted, until the PAM, billing
 * and vault-manage nav items are ported (u32 removes the headless Angular platform with them).
 * Known limitation: they render Angular `bit-nav-item`s, whose open/closed state comes from the
 * Angular `SideNavService`, not the React side nav, so they do not collapse with it.
 */
export function renderHostedNavSlot(id: NavSlot, organization?: Organization): ReactNode {
  switch (id) {
    case "vault-manage-nav":
      return <AngularComponentHost component={VaultManageNavComponent} />;
    case "pam-user":
      return <AngularComponentHost component={PamUserNavSlotComponent} />;
    case "pam-org":
      return organization ? (
        <AngularComponentHost component={PamOrgNavSlotComponent} inputs={{ organization }} />
      ) : null;
    case "free-families":
      return <AngularComponentHost component={BillingFreeFamiliesNavItemComponent} />;
    default:
      return null;
  }
}
