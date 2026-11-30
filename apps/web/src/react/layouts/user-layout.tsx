import { ReactNode, useEffect, useMemo } from "react";
import { map, switchMap } from "rxjs";

import { PasswordManagerLogo } from "@bitwarden/assets/svg";
import {
  canAccessEmergencyAccess,
  singleOrganizationPolicyApplies$,
} from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { SyncService } from "@bitwarden/common/platform/sync";
import { useObservable, useService } from "@bitwarden/react-core";
import { SendPolicyService } from "@bitwarden/send-ui/services/send-policy.service";
import { CoachmarkService } from "@bitwarden/vault/components/coachmark/coachmark.service";
import { useSignalValue, VaultNavSection } from "@bitwarden/vault-react";

import { PremiumSubscriptionRoutingService } from "../../app/billing/individual/services/premium-subscription-routing.service";
import { OrganizationOptions } from "../../app/vault/individual-vault/react/organization-options";

import { renderHostedNavSlot } from "./hosted-slots";
import { useFeatureFlag } from "./layout-hooks";
import { LayoutLogo } from "./layout-logo";
import { LayoutShell } from "./layout-shell";
import { userNavigation } from "./layout-models";
import { NavTree } from "./nav-tree";
import { WebSideNav } from "./web-side-nav";

/**
 * React port of `UserLayoutComponent` (`app-user-layout`): the Password Manager layout. On mount
 * it clears the `layout_frontend` body class and runs a non-forced full sync.
 *
 * Carried from u30: the nav coachmark anchors (`monitorSecurity`, `importData`), the Tools group
 * opening while the import step runs, and the vault nav section all live in this nav. The
 * `VaultBatchBar` portals to the layout footer only with `inLayoutFooter`; the page that renders
 * the bar turns that on once it is a child of this layout (the layout footer is `Layout`'s).
 */
export function UserLayout({ children }: { children?: ReactNode }) {
  const accountService = useService(AccountService);
  const policyService = useService(PolicyService);
  const syncService = useService(SyncService);
  const sendPolicyService = useService(SendPolicyService);
  const routing = useService(PremiumSubscriptionRoutingService);
  const coachmark = useService(CoachmarkService);
  const vfo1 = useFeatureFlag(FeatureFlag.VFO1Foundation);

  useEffect(() => {
    void syncService.fullSync(false);
  }, [syncService]);

  const userId$ = useMemo(() => accountService.activeAccount$.pipe(getUserId), [accountService]);
  const sendEnabled = useObservable(
    useMemo(
      () => sendPolicyService.disableSend$.pipe(map((disabled) => !disabled)),
      [sendPolicyService],
    ),
    false,
  );
  const showEmergencyAccess = useObservable(
    useMemo(
      () => userId$.pipe(switchMap((userId) => canAccessEmergencyAccess(userId, policyService))),
      [userId$, policyService],
    ),
    false,
  );
  const singleOrgPolicyApplies = useObservable(
    useMemo(
      () =>
        userId$.pipe(
          switchMap((userId) => singleOrganizationPolicyApplies$(userId, policyService)),
        ),
      [userId$, policyService],
    ),
    true,
  );
  const subscriptionRoute = useObservable(
    useMemo(() => routing.getSubscriptionRoute$(), [routing]),
    null,
  );
  const activeCoachmarkStep = useSignalValue(coachmark.activeStepId);

  const entries = useMemo(
    () =>
      userNavigation({
        vfo1,
        sendEnabled,
        subscriptionRoute,
        singleOrgPolicyApplies,
        showEmergencyAccess,
        activeCoachmarkStep,
      }),
    [
      vfo1,
      sendEnabled,
      subscriptionRoute,
      singleOrgPolicyApplies,
      showEmergencyAccess,
      activeCoachmarkStep,
    ],
  );

  return (
    <LayoutShell
      sideNav={
        <WebSideNav
          logo={<LayoutLogo logo={PasswordManagerLogo} labelKey="passwordManager" route="/" />}
        >
          <NavTree
            entries={entries}
            renderSlot={(id) =>
              id === "vault-nav" ? (
                <VaultNavSection
                  renderOrganizationOptions={(organizationId: OrganizationId) => (
                    <OrganizationOptions organizationId={organizationId} />
                  )}
                />
              ) : (
                renderHostedNavSlot(id)
              )
            }
          />
        </WebSideNav>
      }
    >
      {children}
    </LayoutShell>
  );
}
