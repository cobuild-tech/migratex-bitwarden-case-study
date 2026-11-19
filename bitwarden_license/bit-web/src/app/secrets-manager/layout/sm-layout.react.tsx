import { ReactNode, useEffect, useMemo, useState } from "react";
import { combineLatest, distinctUntilChanged, EMPTY, filter, startWith, switchMap } from "rxjs";

import { SecretsManagerLogo } from "@bitwarden/assets/svg";
import {
  getOrganizationById,
  OrganizationService,
} from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { useObservable, useParams, useService } from "@bitwarden/react-core";
import { useActiveUserId } from "@bitwarden/web-vault/react/layouts/layout-hooks";
import { LayoutLogo } from "@bitwarden/web-vault/react/layouts/layout-logo";
import { LayoutShell } from "@bitwarden/web-vault/react/layouts/layout-shell";
import { secretsManagerNavigation } from "@bitwarden/web-vault/react/layouts/layout-models";
import { NavTree } from "@bitwarden/web-vault/react/layouts/nav-tree";
import { OrgSwitcher } from "@bitwarden/web-vault/react/layouts/org-switcher";
import { WebSideNav } from "@bitwarden/web-vault/react/layouts/web-side-nav";

import { ProjectService } from "../projects/project.service";
import { SecretService } from "../secrets/secret.service";
import { ServiceAccountService } from "../service-accounts/service-account.service";
import { SecretsManagerPortingApiService } from "../settings/services/sm-porting-api.service";
import { CountService } from "../shared/counts/count.service";

const orgFilter = (org: Organization) => org.canAccessSecretsManager;

type Counts = { projects?: number; secrets?: number; serviceAccounts?: number };

/**
 * React port of `NavigationComponent` (`sm-navigation`), the u26 handoff. Counts reload whenever a
 * project, secret, machine account or import changes, but only while the org is enabled, so
 * selecting a disabled org keeps the previous counts in state (the stale-counts quirk); the nav
 * model hides the end slot for a disabled org.
 */
export function SmNavigation() {
  const { organizationId } = useParams();
  const userId = useActiveUserId();
  const organizationService = useService(OrganizationService);
  const countService = useService(CountService);
  const projectService = useService(ProjectService);
  const secretService = useService(SecretService);
  const serviceAccountService = useService(ServiceAccountService);
  const portingApiService = useService(SecretsManagerPortingApiService);
  const [counts, setCounts] = useState<Counts | undefined>(undefined);

  const org$ = useMemo(
    () =>
      userId == null
        ? EMPTY
        : organizationService.organizations$(userId).pipe(
            getOrganizationById(organizationId),
            distinctUntilChanged((prev, curr) => prev?.id === curr?.id),
          ),
    [organizationService, userId, organizationId],
  );
  const org = useObservable<Organization | undefined>(org$, undefined);

  useEffect(() => {
    // eslint-disable-next-line no-restricted-syntax -- a request per emission; useObservable would subscribe twice.
    const subscription = combineLatest([
      org$,
      projectService.project$.pipe(startWith(null)),
      secretService.secret$.pipe(startWith(null)),
      serviceAccountService.serviceAccount$.pipe(startWith(null)),
      portingApiService.imports$.pipe(startWith(null)),
    ])
      .pipe(
        filter(([o]) => !!o?.enabled),
        switchMap(([o]) => countService.getOrganizationCounts(o.id)),
      )
      .subscribe((c) =>
        setCounts({ projects: c.projects, secrets: c.secrets, serviceAccounts: c.serviceAccounts }),
      );
    return () => subscription.unsubscribe();
  }, [org$, countService, projectService, secretService, serviceAccountService, portingApiService]);

  const entries = useMemo(
    () =>
      org == null
        ? []
        : secretsManagerNavigation({
            organizationId: org.id,
            enabled: org.enabled,
            admin: org.isAdmin,
            counts,
          }),
    [org, counts],
  );

  if (org == null) {
    return null;
  }
  return (
    <WebSideNav
      logo={
        <LayoutLogo logo={SecretsManagerLogo} labelKey="secretsManager" route={`/sm/${org.id}`} />
      }
    >
      <OrgSwitcher filter={orgFilter} hideNewButton basePath="/sm" />
      <NavTree entries={entries} />
    </WebSideNav>
  );
}

/**
 * React port of `LayoutComponent` (`sm-layout`): `<app-layout>` with the side nav in the `sidebar`
 * outlet slot. The named `sidebar` outlet becomes this slot; the route table's layout handle
 * supplies `<SmNavigation />`.
 */
export function SmLayout({
  children,
  sideNav = <SmNavigation />,
}: {
  children?: ReactNode;
  sideNav?: ReactNode;
}) {
  return <LayoutShell sideNav={sideNav}>{children}</LayoutShell>;
}
