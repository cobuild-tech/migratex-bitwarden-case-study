import { ReactNode } from "react";

import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { NavSlot } from "./layout-models";
import {
  FreeFamiliesNavItem,
  PamOrgNavSlot,
  PamUserNavSlot,
  VaultManageNav,
} from "./remaining-nav-slots";

/**
 * The nav pieces no unit has ported to React. They stay Angular, hosted, until the PAM, billing
 * and vault-manage nav items are ported (u32 removes the headless Angular platform with them).
 * Known limitation: they render Angular `bit-nav-item`s, whose open/closed state comes from the
 * Angular `SideNavService`, not the React side nav, so they do not collapse with it.
 */
export function renderHostedNavSlot(id: NavSlot, organization?: Organization): ReactNode {
  switch (id) {
    case "vault-manage-nav":
      return <VaultManageNav />;
    case "pam-user":
      return <PamUserNavSlot />;
    case "pam-org":
      return organization ? <PamOrgNavSlot organization={organization} /> : null;
    case "free-families":
      return <FreeFamiliesNavItem />;
    default:
      return null;
  }
}
