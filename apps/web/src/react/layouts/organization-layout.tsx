import { ReactNode, useEffect, useMemo, useRef } from "react";
import { combineLatest, filter, map, of, switchMap, take } from "rxjs";

import { AdminConsoleLogo } from "@bitwarden/assets/svg";
import {
  canAccessOrgAdmin,
  OrganizationService,
  singleOrganizationPolicyApplies$,
} from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { ProviderService } from "@bitwarden/common/admin-console/abstractions/provider.service";
import { ProviderStatusType } from "@bitwarden/common/admin-console/enums";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { getById } from "@bitwarden/common/platform/misc";
import { Banner } from "@bitwarden/react-components";
import { useI18n, useObservable, useParams, useService } from "@bitwarden/react-core";
import { Vfo1TerminologyService } from "@bitwarden/vault";
import { useSignalValue } from "@bitwarden/vault-react";

import { InviteLinkCalloutService } from "../../app/admin-console/organizations/members/services/invite-link-callout/invite-link-callout.service";
import { FreeFamiliesPolicyService } from "../../app/billing/services/free-families-policy.service";
import { OrganizationWarningsService } from "../../app/billing/organizations/warnings/services";
import { TaxIdWarningComponent } from "../../app/billing/warnings/components";
import { AngularComponentHost } from "../angular-component-host";

import { renderHostedNavSlot } from "./hosted-slots";
import { useActiveUserId } from "./layout-hooks";
import { LayoutLogo } from "./layout-logo";
import { LayoutShell } from "./layout-shell";
import { organizationNavigation } from "./layout-models";
import { organizationLayoutAccess } from "./organization-access";
import { NavTree } from "./nav-tree";
import { OrgSwitcher } from "./org-switcher";
import { WebSideNav } from "./web-side-nav";

const orgFilter = (org: Organization) => canAccessOrgAdmin(org);

/**
 * React port of `OrganizationLayoutComponent` (`app-organization-layout`): the Admin Console.
 * The nav renders once the route's organization has loaded; the page outlet always renders. On
 * mount it clears `layout_frontend` and shows the invite-link callout when the first emitted
 * organization is eligible.
 */
export function OrganizationLayout({ children }: { children?: ReactNode }) {
  const { t } = useI18n();
  const { organizationId } = useParams();
  const userId = useActiveUserId();
  const organizationService = useService(OrganizationService);
  const policyService = useService(PolicyService);
  const providerService = useService(ProviderService);
  const platformUtils = useService(PlatformUtilsService);
  const freeFamilies = useService(FreeFamiliesPolicyService);
  const warnings = useService(OrganizationWarningsService);
  const inviteLinkCallout = useService(InviteLinkCalloutService);
  const terminology = useService(Vfo1TerminologyService);
  const vfo1 = useSignalValue(terminology.enabled);

  const organization$ = useMemo(
    () =>
      userId == null
        ? of<Organization>()
        : organizationService.organizations$(userId).pipe(
            getById(organizationId),
            filter((org): org is Organization => org != null),
          ),
    [organizationService, userId, organizationId],
  );
  const organization = useObservable<Organization | undefined>(organization$, undefined);

  const calloutShown = useRef(false);
  useEffect(() => {
    // The Angular layout ran this once per instance, which outlives an organization switch.
    if (calloutShown.current) {
      return;
    }
    calloutShown.current = true;
    // eslint-disable-next-line no-restricted-syntax -- a one-shot side effect (the callout), torn down on unmount.
    const subscription = organization$
      .pipe(
        take(1),
        switchMap((org) => inviteLinkCallout.showIfEligible(org)),
      )
      .subscribe();
    return () => subscription.unsubscribe();
  }, [organization$, inviteLinkCallout]);

  const sponsoredFamilies = useObservable(
    useMemo(
      () => freeFamilies.showSponsoredFamiliesDropdown$(organization$),
      [freeFamilies, organization$],
    ),
    false,
  );
  const unmanaged = useObservable(
    useMemo(
      () =>
        userId == null
          ? of(true)
          : combineLatest([
              organization$,
              organization$.pipe(switchMap((org) => providerService.get$(org.providerId, userId))),
            ]).pipe(
              map(
                ([org, provider]) =>
                  !org.hasProvider ||
                  !provider ||
                  provider.providerStatus !== ProviderStatusType.Billable,
              ),
            ),
      [organization$, providerService, userId],
    ),
    false,
  );
  const hideNewButton = useObservable(
    useMemo(
      () => (userId == null ? of(false) : singleOrganizationPolicyApplies$(userId, policyService)),
      [policyService, userId],
    ),
    false,
  );

  const entries = useMemo(
    () =>
      organization == null
        ? []
        : organizationNavigation(
            organization.id,
            organizationLayoutAccess(organization, {
              sponsoredFamilies,
              selfHost: platformUtils.isSelfHost(),
              unmanaged,
              vaultTerminology: {
                label: vfo1 ? "sharedFolders" : "collections",
                icon: terminology.iconClass("bwi-collection-shared"),
              },
            }),
          ),
    [organization, sponsoredFamilies, platformUtils, unmanaged, vfo1, terminology],
  );
  const getTaxIdWarning$ = useMemo(
    () => () => organization$.pipe(switchMap((org) => warnings.getTaxIdWarning$(org))),
    [organization$, warnings],
  );

  return (
    <LayoutShell
      sideNav={
        organization && (
          <WebSideNav
            variant="secondary"
            logo={
              <LayoutLogo
                logo={AdminConsoleLogo}
                labelKey="adminConsole"
                route={`/organizations/${organization.id}`}
              />
            }
          >
            <OrgSwitcher
              filter={orgFilter}
              hideNewButton={hideNewButton}
              basePath="/organizations"
            />
            <NavTree entries={entries} renderSlot={(id) => renderHostedNavSlot(id, organization)} />
          </WebSideNav>
        )
      }
      banner={
        organization && (
          <>
            {organization.isProviderUser && (
              <Banner>{t("accessingUsingProvider", organization.providerName)}</Banner>
            )}
            <AngularComponentHost
              component={TaxIdWarningComponent}
              inputs={{
                subscriber: { type: "organization", data: organization },
                getWarning$: getTaxIdWarning$,
              }}
              outputs={{ billingAddressUpdated: () => warnings.refreshTaxIdWarning() }}
            />
          </>
        )
      }
    >
      {children}
    </LayoutShell>
  );
}
