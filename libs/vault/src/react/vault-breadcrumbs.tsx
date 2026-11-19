import { useMemo } from "react";
import { EMPTY, switchMap } from "rxjs";

import { CollectionService } from "@bitwarden/admin-console/common";
import { CollectionView } from "@bitwarden/common/admin-console/models/collections";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { Breadcrumb, Breadcrumbs, IconTile } from "@bitwarden/react-components";
import { useI18n, useObservable, useService } from "@bitwarden/react-core";

import { VaultsNavViewModel } from "../models/vault-nav-view-model";
import { VaultScope } from "../models/vault-scope";
import { VaultNavService } from "../services/vault-nav.service";

import { useRouteHref } from "./use-route-href";
import { vaultBreadcrumbs } from "./vault-breadcrumbs-data";

const NO_COLLECTIONS: CollectionView[] = [];

export type VaultBreadcrumbsProps = {
  /** `[scope]` */
  scope: VaultScope;
};

/**
 * React port of `VaultBreadcrumbsComponent` (`vault-breadcrumbs`): the organization root, then
 * Shared folders → ancestors → the drilled-in shared folder.
 */
export function VaultBreadcrumbs({ scope }: VaultBreadcrumbsProps) {
  const { t } = useI18n();
  const href = useRouteHref();
  const accountService = useService(AccountService);
  const collectionService = useService(CollectionService);
  const vaultNavService = useService(VaultNavService);

  const userId$ = useMemo(() => accountService.activeAccount$.pipe(getUserId), [accountService]);
  const collections = useObservable(
    useMemo(
      () =>
        userId$.pipe(
          switchMap((userId) =>
            userId == null ? EMPTY : collectionService.decryptedCollections$(userId),
          ),
        ),
      [userId$, collectionService],
    ),
    NO_COLLECTIONS,
  );
  const nav = useObservable<VaultsNavViewModel | undefined>(
    useMemo(
      () =>
        userId$.pipe(
          switchMap((userId) => (userId == null ? EMPTY : vaultNavService.viewModel$(userId))),
        ),
      [userId$, vaultNavService],
    ),
    undefined,
  );

  const model = vaultBreadcrumbs(scope, nav, collections, t);

  return (
    <div className="tw-flex tw-w-full tw-min-w-0">
      <Breadcrumbs>
        <Breadcrumb
          href={href(model.orgRootRoute)}
          start={
            <IconTile
              icon={model.orgTile?.icon}
              variant={model.orgTile?.variant ?? "primary"}
              emphasis={model.orgTile?.emphasis ?? "subtle"}
              aria-hidden="true"
            />
          }
        >
          {model.orgNavItem?.label}
        </Breadcrumb>
        {model.trail.map((crumb) => (
          <Breadcrumb
            key={crumb.key}
            icon={crumb.icon}
            href={href(crumb.route, crumb.queryParamsHandling)}
          >
            {crumb.label}
          </Breadcrumb>
        ))}
      </Breadcrumbs>
    </div>
  );
}
